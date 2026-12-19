/**
 * Diseño de la tabla única de DynamoDB. Es la fuente de verdad de llaves e índices:
 * la usan el adaptador, el script que crea la tabla en local y (más adelante) el stack de CDK.
 *
 *   Tabla:  PK = TENANT#<tenantId>                  SK = REQ#<ulid>
 *   GSI1:   GSI1PK = TENANT#<tenantId>#STATUS#<st>  GSI1SK = REQ#<ulid>
 *
 * - La filial va en la llave de partición: toda lectura es un Query dentro de UNA filial.
 * - El id es un ULID (ordenable por fecha), así que ordenar por SK = ordenar por creación.
 * - GSI1 agrupa por filial + estado para filtrar por estado sin Scan.
 */
import type { CreateTableCommandInput } from '@aws-sdk/client-dynamodb';
import type { RequestStatus } from '../../../domain/request.js';

export const GSI1_NAME = 'GSI1';
export const REQUEST_SK_PREFIX = 'REQ#';

export const keys = {
  tenantPk: (tenantId: string) => `TENANT#${tenantId}`,
  requestSk: (id: string) => `${REQUEST_SK_PREFIX}${id}`,
  tenantStatusPk: (tenantId: string, status: RequestStatus) => `TENANT#${tenantId}#STATUS#${status}`,
};

export function requestsTableDefinition(tableName: string): CreateTableCommandInput {
  return {
    TableName: tableName,
    BillingMode: 'PAY_PER_REQUEST',
    AttributeDefinitions: [
      { AttributeName: 'PK', AttributeType: 'S' },
      { AttributeName: 'SK', AttributeType: 'S' },
      { AttributeName: 'GSI1PK', AttributeType: 'S' },
      { AttributeName: 'GSI1SK', AttributeType: 'S' },
    ],
    KeySchema: [
      { AttributeName: 'PK', KeyType: 'HASH' },
      { AttributeName: 'SK', KeyType: 'RANGE' },
    ],
    GlobalSecondaryIndexes: [
      {
        IndexName: GSI1_NAME,
        KeySchema: [
          { AttributeName: 'GSI1PK', KeyType: 'HASH' },
          { AttributeName: 'GSI1SK', KeyType: 'RANGE' },
        ],
        // ALL: el listado filtrado muestra los mismos campos que el general, sin segunda lectura.
        Projection: { ProjectionType: 'ALL' },
      },
    ],
  };
}
