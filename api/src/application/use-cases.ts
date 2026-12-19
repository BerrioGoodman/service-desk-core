/**
 * Casos de uso: lo que la aplicación sabe hacer, orquestando dominio y persistencia.
 * No conocen HTTP ni DynamoDB; reciben sus dependencias (repositorio, generador de ids, reloj)
 * desde el composition root (main.ts) y se pueden probar con el repositorio en memoria.
 *
 * Aislamiento: la filial SIEMPRE sale del actor autenticado (`actor.tenantId`), nunca de la entrada.
 */
import type { Actor, NewRequestInput, RequestStatus, ServiceRequest } from '../domain/request.js';
import { applyAction, createRequest } from '../domain/workflow.js';
import { NotFoundError } from './errors.js';
import type { Page, RequestRepository } from './ports/request-repository.js';

export interface Dependencies {
  readonly repository: RequestRepository;
  readonly newId: () => string;
  readonly now: () => Date;
}

export interface ListRequestsInput {
  readonly status?: RequestStatus | undefined;
  readonly limit?: number | undefined;
  readonly cursor?: string | undefined;
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export function createUseCases({ repository, newId, now }: Dependencies) {
  /** Busca una solicitud de la filial del actor; si no es suya o no existe, NotFoundError. */
  async function getRequest(actor: Actor, id: string): Promise<ServiceRequest> {
    const request = await repository.getById(actor.tenantId, id);
    if (request === undefined) throw new NotFoundError();
    return request;
  }

  async function listRequests(actor: Actor, input: ListRequestsInput): Promise<Page<ServiceRequest>> {
    const limit = Math.min(Math.max(input.limit ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
    return repository.list(actor.tenantId, {
      limit,
      ...(input.status !== undefined && { status: input.status }),
      ...(input.cursor !== undefined && { cursor: input.cursor }),
    });
  }

  async function registerRequest(actor: Actor, input: NewRequestInput): Promise<ServiceRequest> {
    const request = createRequest(input, actor, newId(), now());
    await repository.create(actor.tenantId, request);
    return request;
  }

  /**
   * 1. Lee la solicitud DENTRO de la filial del actor (si es ajena: NotFoundError, sin revelar nada).
   * 2. El dominio decide si la acción es válida (si no: DomainError, y nada se guarda).
   * 3. Guarda solo si nadie la cambió entre la lectura y la escritura (si no: ConcurrencyError).
   */
  async function performAction(actor: Actor, id: string, action: string): Promise<ServiceRequest> {
    const current = await getRequest(actor, id);
    const next = applyAction(current, action, actor, now());
    await repository.save(actor.tenantId, next, current.version);
    return next;
  }

  return { getRequest, listRequests, registerRequest, performAction };
}

export type UseCases = ReturnType<typeof createUseCases>;
