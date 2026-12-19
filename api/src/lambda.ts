/**
 * Punto de entrada en AWS Lambda. Lo empaqueta el stack de CDK (infra/) con esbuild.
 *
 * Lo que está fuera del handler corre una vez por instancia (arranque en frío) y se reutiliza
 * entre invocaciones: configuración, cliente de DynamoDB y app Express.
 * Si la configuración es inválida, la Lambda falla al iniciar y CloudWatch muestra el motivo.
 */
import { createLambdaHandler } from './adapters/in/lambda/lambda-handler.js';
import { composeApplication } from './composition.js';
import { loadConfig } from './config.js';

const { useCases } = composeApplication(loadConfig());

export const handler = createLambdaHandler(useCases);
