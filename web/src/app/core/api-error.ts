import { HttpErrorResponse } from '@angular/common/http';

/** Convierte un error HTTP en un texto para la persona, usando el mensaje de la API cuando existe. */
export function describeError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'No pudimos conectar con el servidor. Revisa tu conexión.';
    const message = (error.error as { message?: unknown } | null)?.message;
    if (typeof message === 'string') return message;
  }
  return 'Ocurrió un error inesperado.';
}
