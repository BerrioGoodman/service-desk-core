# Decisiones de diseño

## Arquitectura

Monolito modular con arquitectura hexagonal ligera. El dominio (`api/src/domain`) son funciones puras sin dependencias de Express ni AWS; los casos de uso hablan con la persistencia a través de un puerto, y los adaptadores (Express en local, Lambda en AWS, DynamoDB, memoria para pruebas) se conectan a mano en un composition root.

- **Descartado: microservicios.** Un solo dominio y un solo equipo: agregarían red, contratos y despliegues coordinados sin resolver ningún problema del negocio.
- **Descartado: capas acopladas a Express.** Impedirían reutilizar el núcleo en Lambda y atarían las pruebas a la infraestructura.

## Modelo de datos

Una entidad (`ServiceRequest`) en una **tabla única de DynamoDB** con un índice secundario global:

| Llave | Valor | Para qué |
| --- | --- | --- |
| `PK` / `SK` | `TENANT#<filial>` / `REQ#<ulid>` | Listar las solicitudes de una filial y consultar una por id |
| `GSI1PK` / `GSI1SK` | `TENANT#<filial>#STATUS#<estado>` / `REQ#<ulid>` | Filtrar por estado dentro de la filial |

El id es un ULID (ordenable por fecha), así que el orden de `SK` es el orden de creación. Cada ítem guarda también `version` (bloqueo optimista) y `history` (quién movió la solicitud, cuándo y de qué etapa a cuál).

## Problema 1: seguimiento de solicitudes

- Toda lectura es `GetItem` o `Query` dentro de la partición de la filial; nunca `Scan`. El costo depende del tamaño de la página, no de las 50.000 solicitudes.
- Paginación por cursor (`LastEvaluatedKey` en base64url), no por offset: la página 100 cuesta lo mismo que la primera.
- El cursor viene del cliente y no se confía en él: debe apuntar a la partición que se consulta, o se rechaza.
- Datos de volumen: `npm run db:seed` carga 50.000 solicitudes en una filial con `BatchWriteItem`, generadas con el propio dominio (historial válido) y con semilla fija (mismos ids en cada carga). `npm run db:benchmark` mide las consultas.
- **Descartado: `Scan` con filtro.** Lee la tabla completa en cada consulta; el tiempo crece con todas las filiales.
- **Descartado: paginación por offset.** DynamoDB no la soporta; simularla obliga a leer y descartar los ítems anteriores.

## Problema 2: el proceso se respeta

El proceso es una **tabla de datos en código** (`workflow-definition.ts`): estado inicial y una regla por acción (`desde`, `hacia`, `rol permitido`). Un ejecutor genérico (`workflow.ts`) valida y aplica el movimiento sin conocer estados por nombre; el estado final se deduce (el que no tiene transiciones de salida).

- Los cambios se piden como **acciones** (`start`, `resolve`, `confirm`, `reject`), nunca como "poner un estado": así nadie puede saltarse etapas.
- La confirmación y el rechazo son exclusivos del rol filial; atender y resolver, del analista.
- Un intento inválido lanza `DomainError` con un código estable y un mensaje que explica por qué; la solicitud no se modifica (las funciones devuelven objetos nuevos).
- Cada regla tiene al menos una prueba, y otras pruebas validan la tabla en sí (todos los estados alcanzables, sin ciclos sin salida).
- **Descartado: tabla de transiciones en base de datos.** Permite cambiar el proceso sin desplegar, pero las pruebas dejan de garantizar el proceso real y reabre la puerta a que cada quien lo modifique. Se justificaría si cada filial tuviera un proceso distinto.

## Problema 3: aislamiento entre filiales

- La filial es parte de la llave de partición y el puerto `RequestRepository` exige `tenantId` en todos sus métodos: no existe una consulta "sin filial".
- Guardar exige que la solicitud exista en esa filial con la versión esperada (`ConditionExpression`): una filial no puede crear ni modificar ítems en la partición de otra.
- Una misma batería de pruebas de contrato corre contra el adaptador en memoria y contra DynamoDB Local (también en CI) y cubre lectura, listado, cursor y escritura entre filiales.

_Pendiente: capa HTTP (identidad simulada y respuesta 404 que no revela existencia)._

## Mejoras identificadas y no construidas

- **Validación de entrada con tabla de reglas.** Hoy `createRequest` usa guard clauses: explícitas y simples, pero reportan un error a la vez. Una lista de reglas `[condición, mensaje]` (estilo FluentValidation) devolvería todos los errores juntos; además, la validación de forma (tipos, longitudes, categoría) podría vivir solo en el borde HTTP con zod, dejando en el dominio únicamente las reglas de negocio.
