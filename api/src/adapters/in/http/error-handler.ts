/**
 * Traduce los errores de las capas internas a respuestas HTTP. Es el único lugar que conoce
 * esa correspondencia: el dominio solo lanza códigos estables (DomainErrorCode).
 *
 * Todas las respuestas de error tienen la misma forma: { error, message, details? }.
 */
import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { NotFoundError } from '../../../application/errors.js';
import { ConcurrencyError, InvalidCursorError } from '../../../application/ports/request-repository.js';
import { DomainError, type DomainErrorCode } from '../../../domain/domain-error.js';

const DOMAIN_STATUS: Record<DomainErrorCode, number> = {
  VALIDATION: 400,
  UNKNOWN_ACTION: 400,
  FORBIDDEN_ACTION: 403,
  INVALID_TRANSITION: 409,
  REQUEST_CLOSED: 409,
};

interface ErrorBody {
  readonly error: string;
  readonly message: string;
  readonly details?: readonly { field: string; message: string }[];
}

function toResponse(error: unknown): { status: number; body: ErrorBody } {
  if (error instanceof DomainError) {
    return { status: DOMAIN_STATUS[error.code], body: { error: error.code, message: error.message } };
  }
  if (error instanceof ZodError) {
    const details = error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
    return { status: 400, body: { error: 'VALIDATION', message: 'La petición tiene datos inválidos.', details } };
  }
  if (error instanceof NotFoundError) {
    return { status: 404, body: { error: 'NOT_FOUND', message: error.message } };
  }
  if (error instanceof ConcurrencyError) {
    return { status: 409, body: { error: 'CONFLICT', message: error.message } };
  }
  if (error instanceof InvalidCursorError) {
    return { status: 400, body: { error: 'INVALID_CURSOR', message: error.message } };
  }
  if (isJsonSyntaxError(error)) {
    return { status: 400, body: { error: 'INVALID_JSON', message: 'El cuerpo de la petición no es un JSON válido.' } };
  }
  // Error inesperado: se registra completo, pero al cliente no se le filtra ningún detalle interno.
  console.error(error);
  return { status: 500, body: { error: 'INTERNAL', message: 'Ocurrió un error inesperado. Inténtalo de nuevo.' } };
}

function isJsonSyntaxError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { type?: unknown }).type === 'entity.parse.failed';
}

// Express reconoce un manejador de errores porque recibe 4 parámetros; `_next` es obligatorio aunque no se use.
export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  const { status, body } = toResponse(error);
  res.status(status).json(body);
}
