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

const server = createApp(useCases).listen(config.port, () => {
  const target = config.dynamoEndpoint ?? 'AWS';
  console.log(`API escuchando en http://localhost:${config.port} (tabla "${config.tableName}", ${target})`);
});

// Apagado ordenado: Docker envía SIGTERM al detener el contenedor. Se dejan de aceptar
// conexiones, se terminan las peticiones en curso y se cierra el cliente de DynamoDB.
// Sin esto, Node (proceso 1 del contenedor) ignora la señal y Docker lo mata a los 10 s.
function shutdown(signal: string): void {
  console.log(`${signal} recibido, cerrando la API…`);
  server.close(() => {
    db.destroy();
    process.exit(0);
  });
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
