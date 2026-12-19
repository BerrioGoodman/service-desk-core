/**
 * Validación de la FORMA de la entrada HTTP (tipos, obligatorios, rangos). Las reglas de negocio
 * siguen en el dominio. zod descarta los campos que no declara: si alguien envía `tenantId` o
 * `status` en el cuerpo, se ignoran.
 */
import { isValid as isValidUlid } from 'ulid';
import { z } from 'zod';
import { MAX_PAGE_SIZE } from '../../../application/use-cases.js';
import { CATEGORIES, REQUEST_STATUSES } from '../../../domain/request.js';

z.config(z.locales.es());

export const listQuerySchema = z.object({
  status: z.enum(REQUEST_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
  cursor: z.string().min(1).max(2048).optional(),
});

export const createRequestSchema = z.object({
  title: z.string().trim().min(1, 'El título es obligatorio.').max(120),
  description: z.string().trim().max(2000).default(''),
  category: z.enum(CATEGORIES),
  amount: z.number().nonnegative().optional(),
});

export const actionSchema = z.object({
  action: z.string().min(1),
});

/** Los ids son ULID. Un id con otro formato no puede existir: se responde igual que "no existe". */
export function isValidRequestId(id: string): boolean {
  return isValidUlid(id);
}
