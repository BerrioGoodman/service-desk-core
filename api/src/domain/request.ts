/**
 * Entidad principal del dominio: una solicitud que una filial envía al centro de servicios.
 * Este archivo solo declara tipos y constantes: no conoce HTTP, DynamoDB ni AWS.
 */

/** Etapas del proceso acordado, en orden. `as const` permite derivar el tipo desde la lista. */
export const REQUEST_STATUSES = ['REGISTRADA', 'EN_ATENCION', 'RESUELTA', 'CERRADA'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const CATEGORIES = ['COMPRAS', 'NOMINA', 'CONTABILIDAD'] as const;
export type Category = (typeof CATEGORIES)[number];

/** Acciones que mueven una solicitud de etapa. Nadie "pone un estado": se pide una acción. */
export const ACTIONS = ['start', 'resolve', 'confirm', 'reject'] as const;
export type Action = (typeof ACTIONS)[number];

/** FILIAL: usuario de la filial que pide. ANALISTA: usuario del centro de servicios que atiende. */
export type Role = 'FILIAL' | 'ANALISTA';

/** Quién ejecuta la operación. En el backend sale del token, nunca del cuerpo de la petición. */
export interface Actor {
  readonly userId: string;
  readonly tenantId: string;
  readonly role: Role;
}

/** Un registro por cada cambio de etapa: sirve de auditoría y para explicar el estado actual. */
export interface StatusChange {
  readonly from: RequestStatus;
  readonly to: RequestStatus;
  readonly action: Action;
  readonly by: string;
  readonly at: string;
}

export interface ServiceRequest {
  readonly id: string;
  readonly tenantId: string;
  readonly title: string;
  readonly description: string;
  readonly category: Category;
  readonly amount?: number;
  readonly status: RequestStatus;
  /** Sube en 1 con cada cambio. Permite detectar escrituras concurrentes (bloqueo optimista). */
  readonly version: number;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly history: readonly StatusChange[];
}

export interface NewRequestInput {
  readonly title: string;
  readonly description: string;
  readonly category: Category;
  readonly amount?: number;
}
