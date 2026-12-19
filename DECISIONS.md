# Decisiones de diseño

## Arquitectura

Monolito modular con arquitectura hexagonal ligera. El dominio (`api/src/domain`) son funciones puras sin dependencias de Express ni AWS; los casos de uso hablan con la persistencia a través de un puerto, y los adaptadores (Express en local, Lambda en AWS, DynamoDB, memoria para pruebas) se conectan a mano en un composition root.

- **Descartado: microservicios.** Un solo dominio y un solo equipo: agregarían red, contratos y despliegues coordinados sin resolver ningún problema del negocio.
- **Descartado: capas acopladas a Express.** Impedirían reutilizar el núcleo en Lambda y atarían las pruebas a la infraestructura.

## Modelo de datos

_Pendiente (persistencia en DynamoDB)._

## Problema 1: seguimiento de solicitudes

_Pendiente._

## Problema 2: el proceso se respeta

El proceso es una **tabla de datos en código** (`workflow-definition.ts`): estado inicial y una regla por acción (`desde`, `hacia`, `rol permitido`). Un ejecutor genérico (`workflow.ts`) valida y aplica el movimiento sin conocer estados por nombre; el estado final se deduce (el que no tiene transiciones de salida).

- Los cambios se piden como **acciones** (`start`, `resolve`, `confirm`, `reject`), nunca como "poner un estado": así nadie puede saltarse etapas.
- La confirmación y el rechazo son exclusivos del rol filial; atender y resolver, del analista.
- Un intento inválido lanza `DomainError` con un código estable y un mensaje que explica por qué; la solicitud no se modifica (las funciones devuelven objetos nuevos).
- Cada regla tiene al menos una prueba, y otras pruebas validan la tabla en sí (todos los estados alcanzables, sin ciclos sin salida).
- **Descartado: tabla de transiciones en base de datos.** Permite cambiar el proceso sin desplegar, pero las pruebas dejan de garantizar el proceso real y reabre la puerta a que cada quien lo modifique. Se justificaría si cada filial tuviera un proceso distinto.

## Problema 3: aislamiento entre filiales

_Pendiente._

## Mejoras identificadas y no construidas

- **Validación de entrada con tabla de reglas.** Hoy `createRequest` usa guard clauses: explícitas y simples, pero reportan un error a la vez. Una lista de reglas `[condición, mensaje]` (estilo FluentValidation) devolvería todos los errores juntos; además, la validación de forma (tipos, longitudes, categoría) podría vivir solo en el borde HTTP con zod, dejando en el dominio únicamente las reglas de negocio.
