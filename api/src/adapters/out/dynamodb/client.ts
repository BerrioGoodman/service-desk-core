import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

export interface DynamoConfig {
  readonly region: string;
  /** Solo en local (DynamoDB Local). En AWS se omite y el SDK usa el endpoint real. */
  readonly endpoint?: string | undefined;
}

/**
 * Crea el Document Client: la versión del SDK que convierte objetos JS a los tipos de DynamoDB
 * ({ S: '…' }, { N: '…' }) y de vuelta, para trabajar con objetos planos.
 */
export function createDocumentClient({ region, endpoint }: DynamoConfig): DynamoDBDocumentClient {
  const client = new DynamoDBClient({
    region,
    // DynamoDB Local acepta cualquier credencial; en AWS se usan las del rol de la Lambda.
    ...(endpoint && { endpoint, credentials: { accessKeyId: 'local', secretAccessKey: 'local' } }),
  });
  return DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true },
  });
}

export function dynamoConfigFromEnv(): DynamoConfig & { readonly tableName: string } {
  return {
    region: process.env.AWS_REGION ?? 'us-east-1',
    endpoint: process.env.DYNAMODB_ENDPOINT,
    tableName: process.env.TABLE_NAME ?? 'service-requests',
  };
}
