/**
 * Punto de entrada de CDK. Validar sin desplegar:  npm run synth
 * (genera la plantilla de CloudFormation en cdk.out/ y empaqueta la Lambda con esbuild).
 *
 * El stack no fija cuenta ni región: se sintetiza sin credenciales de AWS. Al desplegar,
 * CDK toma las del perfil activo (CDK_DEFAULT_ACCOUNT / CDK_DEFAULT_REGION).
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { App, Tags } from 'aws-cdk-lib';
import { ServiceDeskStack } from '../lib/service-desk-stack.js';

const webAssetsPath = fileURLToPath(new URL('../../web/dist/web/browser/', import.meta.url));

if (!existsSync(`${webAssetsPath}index.html`)) {
  console.error('Falta el build de producción de la web. Ejecuta primero:  npm run build --prefix ../web');
  process.exit(1);
}

const app = new App();

new ServiceDeskStack(app, 'ServiceDesk', {
  description: 'Mesa de Solicitudes: web, API y datos',
  webAssetsPath,
  env: { account: process.env['CDK_DEFAULT_ACCOUNT'], region: process.env['CDK_DEFAULT_REGION'] },
});

Tags.of(app).add('project', 'service-desk');
