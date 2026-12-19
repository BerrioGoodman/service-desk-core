/**
 * Traducción entre la entidad del dominio y el ítem que se guarda en DynamoDB.
 * Las llaves (PK, SK, GSI1PK, GSI1SK) son un detalle de almacenamiento: el dominio no las conoce.
 */
import type { ServiceRequest } from '../../../domain/request.js';
import { keys } from './table-schema.js';

export interface RequestItem extends ServiceRequest {
  readonly PK: string;
  readonly SK: string;
  readonly GSI1PK: string;
  readonly GSI1SK: string;
}

/** Entidad → ítem. Si el estado cambia, GSI1PK cambia y DynamoDB mueve el ítem en el índice solo. */
export function toItem(request: ServiceRequest): RequestItem {
  return {
    ...request,
    PK: keys.tenantPk(request.tenantId),
    SK: keys.requestSk(request.id),
    GSI1PK: keys.tenantStatusPk(request.tenantId, request.status),
    GSI1SK: keys.requestSk(request.id),
  };
}

/** Ítem → entidad: quita las llaves. */
export function toDomain(item: RequestItem): ServiceRequest {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { PK, SK, GSI1PK, GSI1SK, ...request } = item;
  return request;
}
