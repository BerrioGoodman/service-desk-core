/**
 * Mide las consultas de la pantalla de seguimiento sobre la filial con 50.000 solicitudes.
 * Uso: npm run db:benchmark (después de npm run db:seed)
 *
 * Cada consulta se repite varias veces y se informa la mediana, para no medir el arranque en frío.
 */
import { DynamoRequestRepository } from '../adapters/out/dynamodb/dynamo-request-repository.js';
import { REQUEST_STATUSES } from '../domain/request.js';
import { db, tableName } from './local-db.js';

const TENANT = 'filial-a';
const PAGE_SIZE = 20;
const RUNS = 7;

const repo = new DynamoRequestRepository(db, tableName);

async function measure(label: string, operation: () => Promise<unknown>): Promise<void> {
  const times: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    await operation();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(`${label.padEnd(48)} mediana ${times[Math.floor(RUNS / 2)]?.toFixed(1)} ms`);
}

const firstPage = await repo.list(TENANT, { limit: PAGE_SIZE });
const sample = firstPage.items[0];
if (sample === undefined) {
  console.error(`La filial ${TENANT} no tiene datos. Ejecuta primero: npm run db:seed`);
  process.exit(1);
}

console.log(`Filial ${TENANT}, páginas de ${PAGE_SIZE}, ${RUNS} repeticiones por consulta:\n`);
await measure('Primera página (sin filtro)', () => repo.list(TENANT, { limit: PAGE_SIZE }));
for (const status of REQUEST_STATUSES) {
  await measure(`Primera página filtrada por ${status}`, () => repo.list(TENANT, { limit: PAGE_SIZE, status }));
}
await measure('Buscar una solicitud por id', () => repo.getById(TENANT, sample.id));

// Página 100: con cursor cuesta lo mismo que la primera (con offset costaría leer 2.000 ítems antes).
let cursor = firstPage.nextCursor;
for (let page = 2; page < 100 && cursor !== undefined; page++) {
  cursor = (await repo.list(TENANT, { limit: PAGE_SIZE, cursor })).nextCursor;
}
if (cursor !== undefined) {
  const deepCursor = cursor;
  await measure('Página 100 (siguiendo el cursor)', () => repo.list(TENANT, { limit: PAGE_SIZE, cursor: deepCursor }));
}

db.destroy();
