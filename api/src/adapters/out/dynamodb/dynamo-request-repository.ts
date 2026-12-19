/**
 * Adaptador DynamoDB del puerto RequestRepository.
 *
 * - Toda lectura es GetItem o Query con la filial en la llave de partición: nunca Scan.
 *   El costo de una consulta depende del tamaño de la página, no del total de solicitudes.
 * - La paginación usa LastEvaluatedKey como cursor opaco (base64url), nunca offset.
 * - Las escrituras usan expresiones condicionales: crear solo si no existe, guardar solo si
 *   la versión no cambió (bloqueo optimista).
 */
import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { GetCommand, PutCommand, QueryCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import {
  ConcurrencyError,
  InvalidCursorError,
  assertSameTenant,
  type ListRequestsQuery,
  type Page,
  type RequestRepository,
} from '../../../application/ports/request-repository.js';
import type { ServiceRequest } from '../../../domain/request.js';
import { toDomain, toItem, type RequestItem } from './request-item.js';
import { GSI1_NAME, REQUEST_SK_PREFIX, keys } from './table-schema.js';

type DynamoKey = Record<string, unknown>;

export class DynamoRequestRepository implements RequestRepository {
  constructor(
    private readonly db: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  async create(tenantId: string, request: ServiceRequest): Promise<void> {
    assertSameTenant(tenantId, request);
    await this.db.send(
      new PutCommand({
        TableName: this.tableName,
        Item: toItem(request),
        ConditionExpression: 'attribute_not_exists(PK)',
      }),
    );
  }

  async getById(tenantId: string, id: string): Promise<ServiceRequest | undefined> {
    const { Item } = await this.db.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: keys.tenantPk(tenantId), SK: keys.requestSk(id) },
      }),
    );
    return Item && toDomain(Item as RequestItem);
  }

  async list(tenantId: string, query: ListRequestsQuery): Promise<Page<ServiceRequest>> {
    // Con filtro de estado se consulta el GSI1; sin filtro, la partición de la filial en la tabla.
    const byStatus = query.status !== undefined;
    const partition = byStatus ? keys.tenantStatusPk(tenantId, query.status) : keys.tenantPk(tenantId);
    const partitionAttribute = byStatus ? 'GSI1PK' : 'PK';
    const sortAttribute = byStatus ? 'GSI1SK' : 'SK';

    const result = await this.db.send(
      new QueryCommand({
        TableName: this.tableName,
        ...(byStatus && { IndexName: GSI1_NAME }),
        KeyConditionExpression: '#pk = :pk AND begins_with(#sk, :prefix)',
        ExpressionAttributeNames: { '#pk': partitionAttribute, '#sk': sortAttribute },
        ExpressionAttributeValues: { ':pk': partition, ':prefix': REQUEST_SK_PREFIX },
        ScanIndexForward: false, // más recientes primero
        Limit: query.limit,
        ...(query.cursor !== undefined && {
          ExclusiveStartKey: decodeCursor(query.cursor, partitionAttribute, partition),
        }),
      }),
    );

    return {
      items: (result.Items ?? []).map((item) => toDomain(item as RequestItem)),
      ...(result.LastEvaluatedKey && { nextCursor: encodeCursor(result.LastEvaluatedKey) }),
    };
  }

  async save(tenantId: string, request: ServiceRequest, expectedVersion: number): Promise<void> {
    assertSameTenant(tenantId, request);
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.tableName,
          Item: toItem(request),
          // Si no existe en ESTA filial, `version` no existe y la condición también falla:
          // save nunca crea registros ni escribe en otra partición.
          ConditionExpression: '#version = :expected',
          ExpressionAttributeNames: { '#version': 'version' },
          ExpressionAttributeValues: { ':expected': expectedVersion },
        }),
      );
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) {
        throw new ConcurrencyError(request.id);
      }
      throw error;
    }
  }
}

function encodeCursor(lastEvaluatedKey: DynamoKey): string {
  return Buffer.from(JSON.stringify(lastEvaluatedKey)).toString('base64url');
}

/**
 * El cursor viene del cliente, así que no se confía en él: debe ser un objeto JSON y apuntar a la
 * misma partición que se está consultando. Un cursor de otra filial se rechaza.
 */
function decodeCursor(cursor: string, partitionAttribute: string, partition: string): DynamoKey {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof parsed === 'object' && parsed !== null && (parsed as DynamoKey)[partitionAttribute] === partition) {
      return parsed as DynamoKey;
    }
  } catch {
    // cae al error de abajo
  }
  throw new InvalidCursorError();
}
