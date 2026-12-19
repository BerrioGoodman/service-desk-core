/**
 * Tipos de las respuestas de la API (espejo de api/src/adapters/in/http/presenters.ts)
 * y los textos con que se muestran a la filial.
 */
export const REQUEST_STATUSES = ['REGISTRADA', 'EN_ATENCION', 'RESUELTA', 'CERRADA'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export type Category = 'COMPRAS' | 'NOMINA' | 'CONTABILIDAD';
export type Action = 'start' | 'resolve' | 'confirm' | 'reject';

export interface RequestSummary {
  readonly id: string;
  readonly title: string;
  readonly category: Category;
  readonly status: RequestStatus;
  readonly amount?: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface HistoryEntry {
  readonly from: RequestStatus;
  readonly to: RequestStatus;
  readonly action: Action;
  readonly by: string;
  readonly at: string;
}

export interface RequestDetail extends RequestSummary {
  readonly description: string;
  readonly createdBy: string;
  readonly history: readonly HistoryEntry[];
}

export interface RequestPage {
  readonly items: readonly RequestSummary[];
  readonly nextCursor: string | null;
}

export const STATUS_LABEL: Readonly<Record<RequestStatus, string>> = {
  REGISTRADA: 'Registrada',
  EN_ATENCION: 'En atención',
  RESUELTA: 'Resuelta',
  CERRADA: 'Cerrada',
};

/** Qué significa cada estado para la filial: responde "¿en qué va mi solicitud?". */
export const STATUS_HINT: Readonly<Record<RequestStatus, string>> = {
  REGISTRADA: 'Recibida. Pendiente de que un analista la tome.',
  EN_ATENCION: 'Un analista la está atendiendo.',
  RESUELTA: 'El analista registró la solución. Falta tu confirmación para cerrarla.',
  CERRADA: 'Confirmaste la solución. La solicitud está cerrada.',
};

export const CATEGORY_LABEL: Readonly<Record<Category, string>> = {
  COMPRAS: 'Compras',
  NOMINA: 'Nómina',
  CONTABILIDAD: 'Contabilidad',
};

export const ACTION_LABEL: Readonly<Record<Action, string>> = {
  start: 'Atención iniciada',
  resolve: 'Solución registrada',
  confirm: 'Solución confirmada',
  reject: 'Solución rechazada: vuelve a atención',
};
