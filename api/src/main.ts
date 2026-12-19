/**
 * Punto de entrada como servidor HTTP (local y Docker). Las piezas concretas se arman en
 * composition.ts; aquí solo se lee la configuración, se escucha el puerto y se apaga en orden.
 * En AWS el punto de entrada es lambda.ts, con la misma composición.
 */
import { createApp } from './adapters/in/http/app.js';
import { composeApplication } from './composition.js';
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
const { db, useCases } = composeApplication(config);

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
