/**
 * Composition root: el único lugar que conoce las implementaciones concretas y las conecta.
 * Aquí se decide que el repositorio es DynamoDB, que los ids son ULID y que la entrada es HTTP.
 * Cambiar cualquiera de esas piezas es cambiar este archivo, no el núcleo.
 */
import { monotonicFactory } from 'ulid';
import { createApp } from './adapters/in/http/app.js';
import { createDocumentClient } from './adapters/out/dynamodb/client.js';
import { DynamoRequestRepository } from './adapters/out/dynamodb/dynamo-request-repository.js';
import { createUseCases } from './application/use-cases.js';
import { ConfigError, loadConfig, type Config } from './config.js';

function readConfigOrExit(): Config {
  try {
    return loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}

const config = readConfigOrExit();
const db = createDocumentClient({ region: config.region, endpoint: config.dynamoEndpoint });

const useCases = createUseCases({
  repository: new DynamoRequestRepository(db, config.tableName),
  newId: monotonicFactory(),
  now: () => new Date(),
});

createApp(useCases).listen(config.port, () => {
  const target = config.dynamoEndpoint ?? 'AWS';
  console.log(`API escuchando en http://localhost:${config.port} (tabla "${config.tableName}", ${target})`);
});
