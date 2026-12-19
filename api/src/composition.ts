/**
 * Arma la aplicación con sus piezas concretas: DynamoDB como repositorio y ULID como ids.
 * La usan los dos puntos de entrada, que solo difieren en cómo llega la petición HTTP:
 *   - main.ts:   servidor HTTP propio (local y Docker).
 *   - lambda.ts: AWS Lambda detrás de API Gateway.
 */
import { monotonicFactory } from 'ulid';
import { createDocumentClient } from './adapters/out/dynamodb/client.js';
import { DynamoRequestRepository } from './adapters/out/dynamodb/dynamo-request-repository.js';
import { createUseCases } from './application/use-cases.js';
import type { Config } from './config.js';

export function composeApplication(config: Config) {
  const db = createDocumentClient({ region: config.region, endpoint: config.dynamoEndpoint });
  const useCases = createUseCases({
    repository: new DynamoRequestRepository(db, config.tableName),
    newId: monotonicFactory(),
    now: () => new Date(),
  });
  return { db, useCases };
}
