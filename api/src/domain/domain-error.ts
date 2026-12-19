/**
 * Error de negocio: alguien intentó algo que las reglas no permiten.
 * El `code` es estable para que los adaptadores lo traduzcan (por ejemplo a un estado HTTP);
 * el `message` es para la persona y explica por qué no se pudo.
 */
export type DomainErrorCode =
  | 'VALIDATION'
  | 'FORBIDDEN_ACTION'
  | 'INVALID_TRANSITION'
  | 'REQUEST_CLOSED'
  | 'UNKNOWN_ACTION';

export class DomainError extends Error {
  readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}
