/**
 * Ejecutor del proceso. No conoce ningún estado por nombre: todas las reglas salen de
 * WORKFLOW (workflow-definition.ts). Aquí solo se valida y se aplica el movimiento.
 *
 * Todo son funciones puras: reciben datos, devuelven datos nuevos o lanzan DomainError.
 * Nunca modifican la solicitud que reciben, así que un intento inválido la deja como estaba.
 */
import { DomainError } from './domain-error.js';
import { ACTIONS, CATEGORIES, type Action, type Actor, type NewRequestInput, type RequestStatus, type ServiceRequest } from './request.js';
import { ROLE_LABEL, WORKFLOW } from './workflow-definition.js';

const TITLE_MAX_LENGTH = 120;

/** Type guard: convierte un string cualquiera (por ejemplo, del cuerpo HTTP) en Action de forma segura. */
export function isAction(value: string): value is Action {
  return (ACTIONS as readonly string[]).includes(value);
}

/** Un estado es final si ninguna transición sale de él. Se deduce de la definición, no se declara. */
export function isFinalStatus(status: RequestStatus): boolean {
  return !Object.values(WORKFLOW.transitions).some((transition) => transition.from === status);
}

/**
 * Crea una solicitud nueva en la etapa inicial del proceso. El id y la fecha llegan desde fuera
 * para que esta función sea determinista y fácil de probar (no genera ids ni lee el reloj).
 */
export function createRequest(
  input: NewRequestInput,
  actor: Actor,
  id: string,
  now: Date = new Date(),
): ServiceRequest {
  if (actor.role !== 'FILIAL') {
    throw new DomainError('FORBIDDEN_ACTION', 'Solo la filial puede registrar solicitudes.');
  }

  const title = input.title.trim();
  if (title.length === 0) {
    throw new DomainError('VALIDATION', 'El título de la solicitud es obligatorio.');
  }
  if (title.length > TITLE_MAX_LENGTH) {
    throw new DomainError('VALIDATION', `El título no puede superar ${TITLE_MAX_LENGTH} caracteres.`);
  }
  if (!CATEGORIES.includes(input.category)) {
    throw new DomainError('VALIDATION', `La categoría debe ser una de: ${CATEGORIES.join(', ')}.`);
  }
  if (input.amount !== undefined && (!Number.isFinite(input.amount) || input.amount < 0)) {
    throw new DomainError('VALIDATION', 'El monto debe ser un número mayor o igual a cero.');
  }

  const timestamp = now.toISOString();
  return {
    id,
    tenantId: actor.tenantId,
    title,
    description: input.description.trim(),
    category: input.category,
    ...(input.amount !== undefined && { amount: input.amount }),
    status: WORKFLOW.initial,
    version: 1,
    createdBy: actor.userId,
    createdAt: timestamp,
    updatedAt: timestamp,
    history: [],
  };
}

/**
 * Aplica una acción del proceso. Devuelve una solicitud NUEVA con la etapa siguiente,
 * o lanza DomainError explicando por qué no se puede.
 *
 * El orden de las validaciones importa para que el mensaje sea el más útil:
 * 1. estado final (cerrada) → nada se puede hacer, sin importar quién lo pida;
 * 2. rol → si esta persona nunca puede hacer la acción, decirlo primero;
 * 3. etapa → la acción existe y es suya, pero no corresponde a la etapa actual.
 */
export function applyAction(
  request: ServiceRequest,
  action: string,
  actor: Actor,
  now: Date = new Date(),
): ServiceRequest {
  if (!isAction(action)) {
    throw new DomainError('UNKNOWN_ACTION', `La acción "${action}" no existe. Acciones válidas: ${ACTIONS.join(', ')}.`);
  }

  if (isFinalStatus(request.status)) {
    throw new DomainError('REQUEST_CLOSED', 'La solicitud está cerrada y no admite cambios.');
  }

  const transition = WORKFLOW.transitions[action];

  if (actor.role !== transition.allowedRole) {
    throw new DomainError(
      'FORBIDDEN_ACTION',
      `Solo ${ROLE_LABEL[transition.allowedRole]} puede ${transition.label} una solicitud.`,
    );
  }

  if (request.status !== transition.from) {
    throw new DomainError(
      'INVALID_TRANSITION',
      `No se puede ${transition.label} una solicitud en estado ${request.status}: ` +
        `esa acción solo aplica cuando está en estado ${transition.from}.`,
    );
  }

  const timestamp = now.toISOString();
  return {
    ...request,
    status: transition.to,
    version: request.version + 1,
    updatedAt: timestamp,
    history: [
      ...request.history,
      { from: request.status, to: transition.to, action, by: actor.userId, at: timestamp },
    ],
  };
}
