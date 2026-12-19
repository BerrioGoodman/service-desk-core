/**
 * Puerto de salida: lo que los casos de uso necesitan de la persistencia, sin saber cómo se guarda.
 * Lo implementan los adaptadores (DynamoDB en local y en AWS, memoria en pruebas).
 *
 * Regla de aislamiento: TODOS los métodos reciben `tenantId` como primer parámetro y el adaptador
 * arma la llave con él. No existe forma de pedir una solicitud "sin filial".
 */
import type { RequestStatus, ServiceRequest } from '../../domain/request.js';

export interface ListRequestsQuery {
  /** Si viene, solo solicitudes en esa etapa. */
  readonly status?: RequestStatus;
  /** Tamaño de página. */
  readonly limit: number;
  /** Cursor opaco devuelto por la página anterior. */
  readonly cursor?: string;
}

export interface Page<T> {
  readonly items: readonly T[];
  /** Ausente cuando no hay más páginas. */
  readonly nextCursor?: string;
}

export interface RequestRepository {
  /** Guarda una solicitud nueva. Falla si ya existe una con el mismo id en la filial. */
  create(tenantId: string, request: ServiceRequest): Promise<void>;

  /** Devuelve la solicitud solo si pertenece a la filial; si no, `undefined` (no revela si existe en otra). */
  getById(tenantId: string, id: string): Promise<ServiceRequest | undefined>;

  /** Lista las solicitudes de la filial, más recientes primero, paginadas por cursor. */
  list(tenantId: string, query: ListRequestsQuery): Promise<Page<ServiceRequest>>;

  /**
   * Reemplaza una solicitud existente solo si su versión guardada sigue siendo `expectedVersion`
   * (bloqueo optimista). Si otra operación la cambió antes, o no existe en esa filial, lanza ConcurrencyError.
   */
  save(tenantId: string, request: ServiceRequest, expectedVersion: number): Promise<void>;
}

/** La solicitud cambió (o no existe) entre la lectura y la escritura: hay que releer y reintentar. */
export class ConcurrencyError extends Error {
  constructor(id: string) {
    super(`La solicitud ${id} fue modificada por otra operación. Vuelve a consultarla e inténtalo de nuevo.`);
    this.name = 'ConcurrencyError';
  }
}

/** El cursor no es válido para esta consulta (manipulado, corrupto o de otra filial). */
export class InvalidCursorError extends Error {
  constructor() {
    super('El cursor de paginación no es válido.');
    this.name = 'InvalidCursorError';
  }
}

/** Protege contra errores de programación: la solicitud debe ser de la filial con la que se llama. */
export function assertSameTenant(tenantId: string, request: ServiceRequest): void {
  if (request.tenantId !== tenantId) {
    throw new Error(`La solicitud ${request.id} no pertenece a la filial ${tenantId}.`);
  }
}
