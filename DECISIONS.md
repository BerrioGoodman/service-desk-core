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
- Pantalla en Angular 20 (standalone, signals, sin zone.js): listado con estado actual, filtro por estado, búsqueda por número, detalle con historial y "cargar más" por cursor. Indica por separado carga, lista vacía (con o sin filtro), error con reintento y número no encontrado.
- **Descartado: paginación numerada con total.** Exige contar las 50.000 solicitudes en cada consulta; "cargar más" con cursor mantiene el costo constante.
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

- **Identidad simulada con tokens opacos** (`Authorization: Bearer demo-filial-a`): el servidor resuelve usuario, filial y rol a partir del token; nada de eso viene del cliente, y un `tenantId` en el cuerpo se descarta. En AWS se reemplaza por un autorizador de Cognito (JWT) que entrega los mismos datos.
- Una solicitud ajena, una inexistente y un id mal formado responden **el mismo 404 con el mismo cuerpo**: no se puede saber si existe en otra filial. Lo demuestran pruebas HTTP con supertest.
- **Descartado: 403 para solicitudes ajenas.** Confirmaría que el id existe.
- **Descartado: filial en la URL o en un header libre** (`/tenants/{id}/requests`): cualquiera la cambia; habría que validarla contra la identidad en cada ruta.

## Infraestructura en AWS (CDK, validada sin desplegar)

`CloudFront → S3` para la web y `CloudFront → /api/* → API Gateway (HTTP API) → Lambda → DynamoDB`. Un solo origen para el navegador, sin CORS, igual que con Nginx en Docker.

- **La Lambda ejecuta la misma app Express** (`serverless-http`): las rutas, la autenticación y la traducción de errores ya están probadas por HTTP; el adaptador Lambda solo traduce eventos.
- **Mínimo privilegio**: la Lambda solo puede `GetItem`, `PutItem` y `Query` sobre su tabla; no puede hacer `Scan` ni borrar.
- **Datos protegidos**: tabla con cifrado, recuperación a un punto en el tiempo, protección contra borrado y `RETAIN`. El bucket de la web es privado (Origin Access Control) y solo acepta HTTPS.
- **Una prueba compara la tabla de CDK con la definición que usa la API**: las llaves no pueden desincronizarse.
- **Descartado: páginas de error de CloudFront para las rutas de Angular.** Se aplican a toda la distribución y convertirían en `index.html` los 404 de la API; una CloudFront Function reescribe solo las rutas sin extensión.

## Configuración y secretos

La solución no maneja secretos; se separa la configuración (endpoint, tabla, puerto) de las credenciales.

- **`api/.env.example` se versiona; `api/.env` no** (`.gitignore`). La plantilla documenta las variables sin valores sensibles; cada quien la copia como `.env` para `npm run dev`. Ningún archivo de entorno real entra al repositorio, así que un secreto agregado por error en el futuro tampoco se publicaría.
- **Docker Compose y CI declaran sus variables en el propio YAML**: son valores no secretos y así la solución se levanta con un solo comando, sin copiar archivos.
- **DynamoDB Local en memoria dentro de Docker Compose**: carga las 50.000 solicitudes en ~20 s, frente a ~4 min cuando guarda en disco. Como el seed es determinista, cada arranque deja los mismos datos. Se pierde lo creado al bajar los contenedores, algo aceptable en una demo.
- **En AWS no hay llaves en archivos ni variables**: la Lambda recibe `TABLE_NAME` desde el stack de CDK y sus credenciales vienen del rol IAM con permisos mínimos. Un secreto real iría en Secrets Manager o SSM Parameter Store.
- **Validación al arrancar** (`config.ts` con zod): si falta o es inválida una variable, la API no arranca y lista todos los problemas. Fuera de AWS exige `DYNAMODB_ENDPOINT`, para no conectarse sin avisar a DynamoDB real.

## Mejoras identificadas y no construidas

- **Actualizar a Angular 22.** El CI audita las dependencias de producción de los tres proyectos (0 vulnerabilidades) y falla ante una alta o crítica. Las alertas restantes son de herramientas de desarrollo de la web: el servidor de Vite, que solo es explotable si se expone a la red (`ng serve` escucha en localhost y la imagen de producción sirve archivos estáticos con Nginx), y Karma. Su corrección llega con Angular 22, y la solución está fijada en Angular 20.

- **Analistas que atienden varias filiales.** En la simulación cada analista pertenece a una filial. Un centro de servicios real necesita analistas con varias filiales asignadas: el actor llevaría la lista y cada consulta indicaría explícitamente la filial, validada contra esa lista.

- **Validación de entrada con tabla de reglas.** Hoy `createRequest` usa guard clauses: explícitas y simples, pero reportan un error a la vez. Una lista de reglas `[condición, mensaje]` (estilo FluentValidation) devolvería todos los errores juntos; además, la validación de forma (tipos, longitudes, categoría) podría vivir solo en el borde HTTP con zod, dejando en el dominio únicamente las reglas de negocio.
