import {
  CreateTableCommand,
  DescribeTableCommand,
  ResourceNotFoundException,
  waitUntilTableExists,
} from '@aws-sdk/client-dynamodb';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { requestsTableDefinition } from './table-schema.js';

/**
 * Crea la tabla si no existe y espera a que esté activa. Idempotente: se puede ejecutar
 * cuantas veces se quiera. Solo para local y pruebas; en AWS la tabla la crea el stack de CDK.
 *
 * @returns true si la creó, false si ya existía.
 */
export async function ensureTable(db: DynamoDBDocumentClient, tableName: string): Promise<boolean> {
  try {
    await db.send(new DescribeTableCommand({ TableName: tableName }));
    return false;
  } catch (error) {
    if (!(error instanceof ResourceNotFoundException)) throw error;
  }

  await db.send(new CreateTableCommand(requestsTableDefinition(tableName)));
  await waitUntilTableExists({ client: db, maxWaitTime: 60 }, { TableName: tableName });
  return true;
}
