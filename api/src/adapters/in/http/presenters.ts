/**
 * Forma de las respuestas JSON. El listado devuelve un resumen (sin historial ni descripción)
 * para que una página pese poco; el detalle devuelve todo, incluido el historial de cambios.
 * `tenantId` y `version` son datos internos y no se exponen.
 */
import type { ServiceRequest } from '../../../domain/request.js';

export function toSummary(request: ServiceRequest) {
  return {
    id: request.id,
    title: request.title,
    category: request.category,
    status: request.status,
    amount: request.amount,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
}

export function toDetail(request: ServiceRequest) {
  return {
    ...toSummary(request),
    description: request.description,
    createdBy: request.createdBy,
    history: request.history,
  };
}
