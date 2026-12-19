/**
 * Ejecuta el contrato del repositorio contra DynamoDB Local real.
 * Necesita DYNAMODB_ENDPOINT (por ejemplo http://localhost:8000); sin esa variable se omite,
 * para que `npm test` funcione sin Docker. En CI siempre se define.
 */
import { DeleteTableCommand } from '@aws-sdk/client-dynamodb';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe } from 'vitest';
import { describeRequestRepositoryContract } from '../../../testing/request-repository.contract.js';
import { createDocumentClient } from './client.js';
import { DynamoRequestRepository } from './dynamo-request-repository.js';
import { ensureTable } from './ensure-table.js';

const endpoint = process.env.DYNAMODB_ENDPOINT;

describe.skipIf(endpoint === undefined)('DynamoDB Local', () => {
  // Una tabla nueva por ejecución, para no mezclar con los datos de prueba de volumen.
  const tableName = `contract-tests-${randomUUID()}`;
  const db = createDocumentClient({ region: 'us-east-1', endpoint });

  beforeAll(async () => {
    await ensureTable(db, tableName);
  });

  afterAll(async () => {
    await db.send(new DeleteTableCommand({ TableName: tableName }));
    db.destroy();
  });

  describeRequestRepositoryContract('DynamoDB', async () => new DynamoRequestRepository(db, tableName));
});
