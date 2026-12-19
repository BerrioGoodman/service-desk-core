import { fileURLToPath } from 'node:url';
import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import { HttpApi, HttpStage, LogGroupLogDestination } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type { ITableV2 } from 'aws-cdk-lib/aws-dynamodb';
import { Architecture, Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

const apiDir = fileURLToPath(new URL('../../api/', import.meta.url));

export interface RequestsApiProps {
  readonly table: ITableV2;
}

/**
 * API REST: una Lambda con la misma app Express que corre en local (api/src/lambda.ts),
 * detrás de un HTTP API de API Gateway que le envía todas las rutas.
 */
export class RequestsApi extends Construct {
  readonly httpApi: HttpApi;
  readonly handler: NodejsFunction;

  constructor(scope: Construct, id: string, props: RequestsApiProps) {
    super(scope, id);

    this.handler = new NodejsFunction(this, 'Handler', {
      description: 'API de la Mesa de Solicitudes',
      entry: `${apiDir}src/lambda.ts`,
      handler: 'handler',
      projectRoot: apiDir,
      depsLockFilePath: `${apiDir}package-lock.json`,
      runtime: Runtime.NODEJS_24_X,
      // Graviton (ARM): más barato y rápido que x86 para este tipo de carga.
      architecture: Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(10),
      environment: {
        TABLE_NAME: props.table.tableName,
        NODE_OPTIONS: '--enable-source-maps',
      },
      bundling: {
        minify: true,
        sourceMap: true,
        // Se empaqueta también el AWS SDK (no se usa el del runtime): lo que se prueba
        // es exactamente lo que se despliega.
        externalModules: [],
      },
      logGroup: new LogGroup(this, 'HandlerLogs', {
        retention: RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });

    // Mínimo privilegio: solo las operaciones que usa el repositorio. Sin Scan ni DeleteItem.
    props.table.grant(this.handler, 'dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query');

    this.httpApi = new HttpApi(this, 'HttpApi', {
      description: 'Mesa de Solicitudes',
      // Ruta $default: todas las rutas van a la Lambda y Express decide (incluido el 404).
      defaultIntegration: new HttpLambdaIntegration('LambdaIntegration', this.handler),
      createDefaultStage: false,
    });

    new HttpStage(this, 'DefaultStage', {
      httpApi: this.httpApi,
      stageName: '$default',
      autoDeploy: true,
      // Límite de peticiones para proteger la Lambda y la tabla de picos o abuso.
      throttle: { rateLimit: 50, burstLimit: 100 },
      accessLogSettings: {
        destination: new LogGroupLogDestination(
          new LogGroup(this, 'AccessLogs', {
            retention: RetentionDays.ONE_MONTH,
            removalPolicy: RemovalPolicy.DESTROY,
          }),
        ),
      },
    });
  }
}
