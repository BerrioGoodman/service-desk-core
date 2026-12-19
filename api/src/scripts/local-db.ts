/**
 * Conexión para los scripts locales. A diferencia de la API, el endpoint por defecto es
 * DynamoDB Local: así un script nunca escribe por accidente en una cuenta real de AWS.
 */
import { createDocumentClient } from '../adapters/out/dynamodb/client.js';

export const tableName = process.env.TABLE_NAME ?? 'service-requests';
export const endpoint = process.env.DYNAMODB_ENDPOINT ?? 'http://localhost:8000';
export const db = createDocumentClient({ region: process.env.AWS_REGION ?? 'us-east-1', endpoint });
