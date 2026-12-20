# Mesa de Solicitudes

[![CI](https://github.com/BerrioGoodman/service-desk-core/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/BerrioGoodman/service-desk-core/actions/workflows/ci.yml)

Aplicación multi-tenant para que las filiales registren solicitudes al centro de servicios compartidos y consulten en todo momento en qué estado van.

- **Seguimiento:** cada filial ve sus solicitudes y su estado, filtra por estado y busca por número. Responde rápido con 50.000 solicitudes.
- **Proceso:** las solicitudes avanzan por `REGISTRADA → EN_ATENCION → RESUELTA → CERRADA`. La filial confirma o rechaza la solución, y una solicitud cerrada no admite cambios. El backend rechaza cualquier otro movimiento con un mensaje claro.
- **Aislamiento:** ninguna filial puede ver ni modificar las solicitudes de otra, ni siquiera saber si existen.

Las decisiones de diseño y las alternativas descartadas están en [DECISIONS.md](DECISIONS.md).

## Ejecutar

Requisito: Docker con Docker Compose.

```bash
docker compose up --build
```

Abre http://localhost:4200 y elige un usuario de prueba arriba a la derecha.

La primera vez tarda unos 2 minutos, porque construye las imágenes; después, unos 30 segundos. El comando hace cuatro cosas, y cada paso espera a que el anterior esté sano:

1. levanta DynamoDB Local;
2. carga los datos de prueba;
3. arranca la API (puerto 3000);
4. sirve la web con Nginx, que también redirige `/api` a la API.

Si el puerto 4200 está ocupado, elige otro con `WEB_PORT=4300 docker compose up --build`. En PowerShell, ejecuta `$env:WEB_PORT=4300` antes del comando.

Para detener todo: `docker compose down`.

## Usuarios de prueba

La identidad es simulada. Cada usuario tiene un token, y el servidor resuelve a partir de él la filial y el rol:

| Usuario | Token | Rol | Filial |
| --- | --- | --- | --- |
| Ana | `demo-filial-a` | Filial | A: 50.000 solicitudes |
| Bruno | `demo-filial-b` | Filial | B: 40 solicitudes |
| Carla | `demo-filial-c` | Filial | C: sin solicitudes (estado vacío) |
| Luis | `demo-analista-a` | Analista | A |
| Marta | `demo-analista-b` | Analista | B |

En la web se elige el usuario en el selector "Usuario de prueba" del menú lateral. En la API se envía el token como `Authorization: Bearer <token>`.

## Datos de prueba

`docker compose up` los carga automáticamente. Son 50.000 solicitudes en la filial A, 40 en la B y ninguna en la C, en todas las etapas del proceso y con un historial coherente.

- **Siempre los mismos:** se generan con una semilla fija, así que los ids son iguales en cada carga.
- **Válidos por construcción:** se crean con las mismas funciones del dominio que usa la API, de modo que cada historial respeta el proceso.
- **Se recargan en cada arranque:** DynamoDB Local corre en memoria dentro de Compose, así que carga las 50.000 solicitudes en unos 20 segundos, frente a unos 4 minutos si guarda en disco. Lo que crees durante una prueba se pierde al bajar los contenedores.
- **Carga y medición manuales:** con DynamoDB arriba, desde `api/`:

  ```bash
  npm run db:seed        # crea la tabla y carga los datos; omite las filiales que ya los tienen
  npm run db:benchmark   # mide las consultas de la pantalla sobre la filial A
  ```

Resultados de `db:benchmark` con 50.000 solicitudes en DynamoDB Local (mediana de 7 ejecuciones):

| Consulta | Tiempo |
| --- | --- |
| Primera página (20 solicitudes) | ~8 ms |
| Primera página filtrada por estado | 6 a 8 ms |
| Página 100 (avanzando con el cursor) | ~4 ms |
| Una solicitud por id | ~3 ms |

## Probar la API

Con el sistema arriba, la API responde en `http://localhost:4200/api`, a través de Nginx, y también directamente en `http://localhost:3000/api`.

| Método y ruta | Qué hace |
| --- | --- |
| `GET /api/requests?status=&limit=&cursor=` | Lista las solicitudes de la filial del usuario, de la más reciente a la más antigua |
| `GET /api/requests/:id` | Detalle con historial |
| `POST /api/requests` | Registra una solicitud: `{ "title", "description", "category", "amount" }`; `category` es `COMPRAS`, `NOMINA` o `CONTABILIDAD` |
| `POST /api/requests/:id/actions` | Avanza en el proceso: `{ "action": "start" \| "resolve" \| "confirm" \| "reject" }` |

`start` y `resolve` las ejecuta el analista; `confirm` y `reject`, la filial.

```bash
# Registrar como filial B y tomar el id de la respuesta
curl -X POST http://localhost:4200/api/requests \
  -H "Authorization: Bearer demo-filial-b" -H "Content-Type: application/json" \
  -d '{"title":"Pago a proveedor","category":"COMPRAS","amount":1500000}'

# Saltarse una etapa: 409 con un mensaje que explica por qué
curl -X POST http://localhost:4200/api/requests/<id>/actions \
  -H "Authorization: Bearer demo-analista-b" -H "Content-Type: application/json" \
  -d '{"action":"resolve"}'

# La filial A pide la solicitud de la filial B: 404, igual que si no existiera
curl http://localhost:4200/api/requests/<id> -H "Authorization: Bearer demo-filial-a"
```

## Desarrollo sin Docker

Requisito: Node.js 24 (ver `.nvmrc`).

```bash
docker compose up -d dynamodb                       # solo la base de datos

cd api
cp .env.example .env                                # en PowerShell: Copy-Item .env.example .env
npm ci
npm run db:seed
npm run dev                                         # API en http://localhost:3000

cd ../web                                           # en otra terminal
npm ci
npm start                                           # web en http://localhost:4200, con /api hacia la API
```

`api/.env` no se versiona; `api/.env.example` documenta las variables sin valores sensibles. La API valida su configuración al arrancar: si falta o es inválida una variable, no arranca y lista los problemas. Fuera de AWS exige `DYNAMODB_ENDPOINT`, para no conectarse sin querer a DynamoDB real.

## Pruebas

| Proyecto | Comando | Qué cubre |
| --- | --- | --- |
| `api/` | `npm test` | 105 pruebas: reglas del proceso, casos de uso, API HTTP (incluido el aislamiento), adaptador Lambda, configuración y contrato del repositorio |
| `web/` | `npm test -- --watch=false --browsers=ChromeHeadless` | 16 pruebas: listado, filtro por estado desde la URL, búsqueda, estados vacío y de error, cambio de usuario e interceptor |
| `infra/` | `npm test` | 13 pruebas sobre la plantilla de CloudFormation: mínimo privilegio, protección de datos y tabla idéntica a la de la API |

Las pruebas de contrato del repositorio corren contra el adaptador en memoria y, si `DYNAMODB_ENDPOINT` está definido, también contra DynamoDB Local. Cada proyecto tiene además `npm run lint` y, en `api/` e `infra/`, `npm run typecheck`.

## Validar la infraestructura (sin desplegar)

El stack de AWS CDK está en `infra/`: CloudFront, S3, API Gateway, Lambda y DynamoDB. Se valida sin credenciales de AWS: el último comando genera la plantilla de CloudFormation y empaqueta la Lambda.

```bash
npm ci --prefix api
npm ci --prefix web && npm run build --prefix web
cd infra
npm ci
npm test
npm run synth          # plantilla en infra/cdk.out/ServiceDesk.template.json
```

## Integración continua

[GitHub Actions](.github/workflows/ci.yml) corre cuatro jobs en paralelo en cada pull request y en cada push a `main`:

| Job | Qué verifica |
| --- | --- |
| API | Auditoría de dependencias, typecheck, lint y pruebas, con el contrato contra DynamoDB Local |
| Web | Auditoría de dependencias, lint con reglas de accesibilidad, pruebas en Chrome headless y build de producción |
| Infra | Auditoría de dependencias, typecheck, lint, pruebas del stack y `cdk synth`; publica la plantilla como artefacto del run |
| Docker Compose | `docker compose up` completo y una prueba de humo a través de Nginx: la web carga, hay datos, otra filial recibe 404 y sin token se recibe 401 |

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `api/src/domain` | Reglas del negocio: proceso, transiciones y validación. Sin dependencias de Express ni de AWS. |
| `api/src/application` | Casos de uso y puerto del repositorio |
| `api/src/adapters` | Entrada (HTTP con Express, Lambda) y salida (DynamoDB, memoria para pruebas) |
| `api/src/scripts` | Carga de datos de prueba y medición de consultas |
| `web/` | Frontend en Angular 20: standalone, signals, sin zone.js |
| `infra/` | Infraestructura como código con AWS CDK |
| `docker-compose.yml` | Levanta toda la solución con un comando |

## Qué quedó por fuera

- **Crear solicitudes y ejecutar acciones desde la interfaz.** La pantalla resuelve el seguimiento; registrar y mover solicitudes está en la API, con sus reglas probadas, pero sin pantalla.
- **Identidad real.** Los tokens son simulados. En AWS se reemplazarían por Cognito con un authorizer JWT en API Gateway, que entregaría los mismos datos (usuario, filial y rol).
- **Despliegue en AWS.** El stack se valida con `cdk synth` y pruebas, pero no se despliega. Antes de hacerlo faltaría la identidad real, cerrar el acceso directo a la URL de API Gateway (con una cabecera secreta desde CloudFront o con WAF) y configurar un dominio propio.
- **Analistas con varias filiales.** En la simulación, cada analista pertenece a una filial.
- **Búsqueda por texto, filtros por categoría o fecha, y notificaciones** al cambiar de estado.
- **Auditoría completa.** El historial registra cada cambio de etapa (quién, cuándo, de dónde a dónde), pero no otros cambios ni consultas.
- **Pruebas de extremo a extremo en navegador.** El flujo completo lo cubre la prueba de humo de Docker Compose a nivel HTTP, más las pruebas de componentes de Angular.
- **Persistencia de datos en el entorno local.** DynamoDB Local corre en memoria para que cada arranque sea rápido y con los mismos datos.
