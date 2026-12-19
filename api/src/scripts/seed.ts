/**
 * Carga los datos de prueba de volumen en DynamoDB Local. Uso: npm run db:seed
 *
 * - Crea la tabla si no existe.
 * - Una filial que ya tiene datos se omite: volver a ejecutarlo es seguro y rápido.
 * - Escribe con BatchWriteItem (máximo 25 ítems por llamada, límite de DynamoDB) y varias
 *   llamadas en paralelo; reintenta los ítems que DynamoDB devuelva sin procesar.
 */
import { BatchWriteCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { setTimeout as sleep } from 'node:timers/promises';
import { ensureTable } from '../adapters/out/dynamodb/ensure-table.js';
import { toItem } from '../adapters/out/dynamodb/request-item.js';
import { keys } from '../adapters/out/dynamodb/table-schema.js';
import type { ServiceRequest } from '../domain/request.js';
import { db, endpoint, tableName } from './local-db.js';
import { SEED_TENANTS, generateRequests } from './seed-data.js';

const BATCH_SIZE = 25;
const PARALLEL_BATCHES = 8;
const MAX_RETRIES = 8;
/** Fecha de referencia fija: con ella el generador produce siempre los mismos ids. */
const SEED_REFERENCE_DATE = new Date('2026-12-15T00:00:00.000Z');

type WriteRequest = { PutRequest: { Item: Record<string, unknown> } };

async function tenantHasData(tenantId: string): Promise<boolean> {
  const { Count } = await db.send(
    new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: 'PK = :pk',
      ExpressionAttributeValues: { ':pk': keys.tenantPk(tenantId) },
      Limit: 1,
      Select: 'COUNT',
    }),
  );
  return (Count ?? 0) > 0;
}

async function writeBatch(requests: readonly ServiceRequest[]): Promise<void> {
  let pending: WriteRequest[] = requests.map((r) => ({ PutRequest: { Item: { ...toItem(r) } } }));
  for (let attempt = 0; pending.length > 0; attempt++) {
    if (attempt > MAX_RETRIES) throw new Error(`No se pudieron escribir ${pending.length} ítems tras ${MAX_RETRIES} reintentos.`);
    if (attempt > 0) await sleep(50 * 2 ** attempt); // backoff exponencial
    const { UnprocessedItems } = await db.send(new BatchWriteCommand({ RequestItems: { [tableName]: pending } }));
    pending = (UnprocessedItems?.[tableName] ?? []) as WriteRequest[];
  }
}

async function seedTenant(tenantId: string, count: number): Promise<void> {
  if (count === 0) {
    console.log(`- ${tenantId}: sin solicitudes (sirve para ver el estado vacío en la pantalla).`);
    return;
  }
  if (await tenantHasData(tenantId)) {
    console.log(`- ${tenantId}: ya tiene datos, se omite.`);
    return;
  }

  const started = performance.now();
  let written = 0;
  let batch: ServiceRequest[] = [];
  let inFlight: Promise<void>[] = [];

  for (const request of generateRequests({ tenantId, count }, SEED_REFERENCE_DATE)) {
    batch.push(request);
    if (batch.length === BATCH_SIZE) {
      inFlight.push(writeBatch(batch));
      batch = [];
    }
    if (inFlight.length === PARALLEL_BATCHES) {
      await Promise.all(inFlight);
      written += inFlight.length * BATCH_SIZE;
      inFlight = [];
      if (written % 5_000 === 0) console.log(`  ${tenantId}: ${written.toLocaleString('es-CO')} / ${count.toLocaleString('es-CO')}`);
    }
  }
  if (batch.length > 0) inFlight.push(writeBatch(batch));
  await Promise.all(inFlight);

  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`- ${tenantId}: ${count.toLocaleString('es-CO')} solicitudes cargadas en ${seconds} s.`);
}

console.log(`Cargando datos de prueba en "${tableName}" (${endpoint})…`);
await ensureTable(db, tableName);
for (const { tenantId, count } of SEED_TENANTS) {
  await seedTenant(tenantId, count);
}
console.log('Listo.');
db.destroy();
