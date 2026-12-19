# Mesa de Solicitudes

Aplicación multi-tenant para que las filiales registren solicitudes al centro de servicios compartidos y consulten en todo momento en qué estado van.

> En construcción. Este README se completa al final con instrucciones de ejecución, carga de datos de prueba y alcance.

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
