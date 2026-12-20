# Decisiones de diseño

**Arquitectura.** Monolito modular con arquitectura hexagonal ligera. El dominio son funciones puras, los casos de uso dependen de un puerto de persistencia, y los adaptadores (Express, Lambda, DynamoDB, memoria) se conectan en `composition.ts`. *Descartado: microservicios.* Con un solo dominio y un solo equipo, sumarían red y despliegues sin resolver nada del negocio.

## Modelo de datos

Una entidad, `ServiceRequest`, en una tabla única de DynamoDB:

| Llave | Valor | Patrón de acceso |
| --- | --- | --- |
| `PK` / `SK` | `TENANT#<filial>` / `REQ#<ulid>` | Listar las solicitudes de una filial y leer una por id |
| `GSI1PK` / `GSI1SK` | `TENANT#<filial>#STATUS#<estado>` / `REQ#<ulid>` | Filtrar por estado dentro de la filial |

El id es un ULID (ordenado por fecha de creación). Cada ítem guarda `version` (bloqueo optimista) e `history`: quién movió la solicitud, cuándo y entre qué etapas.

## Problema 1: saber en qué va una solicitud

- Toda lectura es `GetItem` o `Query` dentro de la partición de la filial; el filtro por estado usa GSI1. El costo depende de la página, no de las 50.000 solicitudes.
- La paginación usa un cursor, y el servidor verifica que pertenezca a la filial.
- La pantalla en Angular (Tailwind, sin librería de componentes) ofrece filtro por estado, búsqueda por número e historial, y muestra estados de vacío y de error con reintento. El filtro vive en la URL (`?estado=`): se puede recargar, compartir y volver atrás.
- **Descartado: `Scan` con filtro, o paginación con total.** Los dos leen todas las solicitudes.

## Problema 2: el proceso se respeta

- El proceso es una tabla de datos en código (`workflow-definition.ts`) con origen, destino y rol de cada acción. Un ejecutor genérico la aplica.
- Se piden acciones (`start`, `resolve`, `confirm`, `reject`), nunca "poner un estado", así que no hay forma de saltarse etapas.
- Un intento inválido responde con un código estable y un mensaje claro (400, 403 o 409), y la solicitud no cambia. Cada regla tiene su prueba.
- **Descartado: transiciones en base de datos.** Permitirían cambiar el proceso sin desplegar, pero las pruebas dejarían de garantizar el proceso real.

## Problema 3: aislamiento entre filiales

- La filial es la llave de partición, y el puerto exige `tenantId` en cada método: no existe una consulta sin filial.
- La filial sale del token que resuelve el servidor, nunca de la URL ni del cuerpo.
- Una solicitud ajena, una inexistente y un id mal formado responden el mismo 404.
- Las mismas pruebas de contrato corren contra el adaptador en memoria y contra DynamoDB Local.
- **Descartado: 403 para solicitudes ajenas**, porque confirmaría que el id existe.

## Infraestructura y secretos

- **AWS CDK:** CloudFront sirve la web desde S3 y envía `/api/*` a una Lambda (la misma app Express) a través de API Gateway. La Lambda solo puede `GetItem`, `PutItem` y `Query`. Se valida con `cdk synth`.
- **Sin secretos:** `.env.example` se versiona y `.env` no. Compose y el CI declaran valores no secretos. En AWS, las credenciales vienen del rol IAM.
- **Descartado: páginas de error de CloudFront para Angular.** Convertirían los 404 de la API en `index.html`; se usa una CloudFront Function.

## Mejoras identificadas y no construidas

- **Actualizar a Angular 22.** El CI audita las dependencias de producción de los tres proyectos (0 vulnerabilidades) y falla ante una alta o crítica. Las alertas restantes son de herramientas de desarrollo de la web: el servidor de Vite, que solo es explotable si se expone a la red (`ng serve` escucha en localhost y la imagen de producción sirve archivos estáticos con Nginx), y Karma. Su corrección llega con Angular 22, y la solución está fijada en Angular 20.

Identidad con Cognito. Analistas con varias filiales. Búsqueda por texto y filtros por categoría o fecha. Notificaciones con DynamoDB Streams. Validación con tabla de reglas en lugar de guard clauses. Angular 22.
