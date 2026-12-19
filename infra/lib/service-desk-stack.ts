import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { RequestsApi } from './requests-api.js';
import { RequestsTable } from './requests-table.js';
import { WebHosting } from './web-hosting.js';

export interface ServiceDeskStackProps extends StackProps {
  /** Carpeta con el build de producción de Angular (web/dist/web/browser). */
  readonly webAssetsPath: string;
}

/**
 *   Navegador ──HTTPS──▶ CloudFront ──/*──────▶ S3 (Angular, privado)
 *                                   └─/api/*──▶ API Gateway (HTTP API) ──▶ Lambda ──▶ DynamoDB
 */
export class ServiceDeskStack extends Stack {
  constructor(scope: Construct, id: string, props: ServiceDeskStackProps) {
    super(scope, id, props);

    const { table } = new RequestsTable(this, 'Data');
    const api = new RequestsApi(this, 'Api', { table });
    const web = new WebHosting(this, 'Web', { api: api.httpApi, webAssetsPath: props.webAssetsPath });

    new CfnOutput(this, 'WebUrl', {
      description: 'URL de la aplicación',
      value: `https://${web.distribution.distributionDomainName}`,
    });
    new CfnOutput(this, 'TableName', { description: 'Tabla de DynamoDB', value: table.tableName });
  }
}
