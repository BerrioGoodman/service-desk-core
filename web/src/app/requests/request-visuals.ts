import type { IconName } from '../ui/icon';
import type { Category, RequestStatus } from './request.model';

/**
 * Cómo se ve cada estado y categoría. Va aparte de request.model.ts, que solo describe la API.
 * Las clases de Tailwind se escriben completas para que Tailwind las encuentre al compilar.
 */
export const STATUS_ICON: Readonly<Record<RequestStatus, IconName>> = {
  REGISTRADA: 'clock',
  EN_ATENCION: 'bolt',
  RESUELTA: 'check',
  CERRADA: 'lock',
};

export const STATUS_TONE: Readonly<Record<RequestStatus, { readonly pill: string; readonly dot: string }>> = {
  REGISTRADA: { pill: 'bg-slate-100 text-slate-700', dot: 'bg-slate-400' },
  EN_ATENCION: { pill: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500' },
  RESUELTA: { pill: 'bg-blue-100 text-blue-800', dot: 'bg-blue-500' },
  CERRADA: { pill: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500' },
};

export const CATEGORY_VISUAL: Readonly<Record<Category, { readonly icon: IconName; readonly tone: string }>> = {
  COMPRAS: { icon: 'cart', tone: 'bg-orange-100 text-orange-600' },
  NOMINA: { icon: 'users', tone: 'bg-emerald-100 text-emerald-600' },
  CONTABILIDAD: { icon: 'calculator', tone: 'bg-violet-100 text-violet-600' },
};
