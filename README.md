# Mesa de Solicitudes

[![CI](https://github.com/BerrioGoodman/service-desk-core/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/BerrioGoodman/service-desk-core/actions/workflows/ci.yml)

Aplicación multi-tenant para que las filiales registren solicitudes al centro de servicios compartidos y consulten en todo momento en qué estado van.

> En construcción. Este README se completa al final con instrucciones de desarrollo, pruebas y alcance.

## Ejecutar

```bash
docker compose up --build
```

Abre http://localhost:4200 y elige un usuario de prueba arriba a la derecha.

La primera vez tarda unos 2 minutos, porque construye las imágenes; después, unos 30 segundos. El comando:

1. levanta DynamoDB Local;
2. carga los datos de prueba (50.000 solicitudes en la filial A, 40 en la B y ninguna en la C);
3. arranca la API;
4. sirve la web con Nginx.

DynamoDB corre en memoria: cada arranque empieza con los mismos datos de prueba.

Si el puerto 4200 está ocupado, elige otro con la variable `WEB_PORT`, por ejemplo `WEB_PORT=4300 docker compose up --build` (en PowerShell: `$env:WEB_PORT=4300` antes del comando).

## Validar la infraestructura (sin desplegar)

El stack de AWS CDK (`infra/`) se valida sin credenciales de AWS. El comando genera la plantilla de CloudFormation y empaqueta la Lambda:

```bash
npm ci --prefix api
npm ci --prefix web && npm run build --prefix web
cd infra
npm ci
npm test        # pruebas sobre la plantilla
npm run synth   # cdk synth: plantilla en infra/cdk.out
```

## Estructura

| Carpeta | Contenido |
| --- | --- |
| `api/` | Backend en Node.js + TypeScript (arquitectura hexagonal) |
| `web/` | Frontend en Angular 20 |
| `infra/` | Infraestructura como código con AWS CDK |
| `docker-compose.yml` | Levanta toda la solución en local |

## Requisitos

- Node.js 24 (ver `.nvmrc`)
- Docker con Docker Compose
