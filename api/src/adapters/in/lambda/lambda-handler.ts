/**
 * Adaptador de entrada para AWS Lambda detrás de API Gateway (HTTP API, eventos v2).
 *
 * No define rutas propias: convierte el evento de API Gateway en una petición HTTP y se la
 * pasa a la misma app Express que corre en local. Así la autenticación, la validación, las
 * reglas y la traducción de errores son idénticas en los dos entornos, y las pruebas HTTP
 * (app.test.ts) cubren a ambos.
 */
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2, Context } from 'aws-lambda';
import serverless from 'serverless-http';
import type { UseCases } from '../../../application/use-cases.js';
import { createApp } from '../http/app.js';

export type LambdaHandler = (
  event: APIGatewayProxyEventV2,
  context: Context,
) => Promise<APIGatewayProxyStructuredResultV2>;

export function createLambdaHandler(useCases: UseCases): LambdaHandler {
  const handle = serverless(createApp(useCases));
  return async (event, context) => (await handle(event, context)) as APIGatewayProxyStructuredResultV2;
}
