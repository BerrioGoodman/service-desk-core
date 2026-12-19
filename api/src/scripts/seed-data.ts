/**
 * Generador de datos de prueba de volumen. Es determinista: con la misma semilla produce
 * exactamente las mismas solicitudes (mismos ids), así que volver a cargarlas no duplica nada.
 *
 * Las solicitudes se construyen con el propio dominio (createRequest + applyAction): cada una
 * tiene un historial que respeta el proceso, igual que si la hubieran movido usuarios reales.
 */
import { ulid } from 'ulid';
import type { Action, Actor, Category, RequestStatus, ServiceRequest } from '../domain/request.js';
import { applyAction, createRequest } from '../domain/workflow.js';

export interface SeedTenant {
  readonly tenantId: string;
  readonly count: number;
}

/** filial-a: volumen (50.000). filial-b: pocas, para comparar. filial-c: ninguna, para ver el estado vacío. */
export const SEED_TENANTS: readonly SeedTenant[] = [
  { tenantId: 'filial-a', count: 50_000 },
  { tenantId: 'filial-b', count: 40 },
  { tenantId: 'filial-c', count: 0 },
];

/** Generador pseudoaleatorio con semilla (mulberry32): rápido y reproducible. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Distribución de estados finales: la mayoría cerradas, como en una mesa con historia. */
const STATUS_WEIGHTS: readonly (readonly [RequestStatus, number])[] = [
  ['REGISTRADA', 0.1],
  ['EN_ATENCION', 0.2],
  ['RESUELTA', 0.15],
  ['CERRADA', 0.55],
];

/** Acciones para llegar a cada estado desde REGISTRADA (camino feliz). */
const PATH_TO: Record<RequestStatus, readonly Action[]> = {
  REGISTRADA: [],
  EN_ATENCION: ['start'],
  RESUELTA: ['start', 'resolve'],
  CERRADA: ['start', 'resolve', 'confirm'],
};

const TITLES: Record<Category, readonly string[]> = {
  COMPRAS: ['Orden de compra de insumos', 'Pago a proveedor', 'Cotización de equipos', 'Alta de proveedor nuevo'],
  NOMINA: ['Ajuste de nómina', 'Certificado laboral', 'Novedad de incapacidad', 'Liquidación de vacaciones'],
  CONTABILIDAD: ['Conciliación bancaria', 'Causación de factura', 'Ajuste contable', 'Reporte de impuestos'],
};
const CATEGORY_LIST: readonly Category[] = ['COMPRAS', 'NOMINA', 'CONTABILIDAD'];

const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_SPAN_DAYS = 730;

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)] as T;
}

function pickStatus(random: () => number): RequestStatus {
  let roll = random();
  for (const [status, weight] of STATUS_WEIGHTS) {
    roll -= weight;
    if (roll < 0) return status;
  }
  return 'CERRADA';
}

export function* generateRequests(tenant: SeedTenant, now: Date): Generator<ServiceRequest> {
  const random = seededRandom([...tenant.tenantId].reduce((acc, ch) => acc * 31 + (ch.codePointAt(0) ?? 0), 7));
  const filial: Actor = { userId: `usuario@${tenant.tenantId}`, tenantId: tenant.tenantId, role: 'FILIAL' };
  const analista: Actor = { userId: 'analista@centro-servicios', tenantId: tenant.tenantId, role: 'ANALISTA' };

  for (let i = 1; i <= tenant.count; i++) {
    const createdMs = Math.floor(now.getTime() - random() * HISTORY_SPAN_DAYS * DAY_MS);
    const category = pick(CATEGORY_LIST, random);
    const id = ulid(createdMs, random);

    let request = createRequest(
      {
        title: `${pick(TITLES[category], random)} #${i}`,
        description: `Solicitud de ${category.toLowerCase()} generada para pruebas de volumen.`,
        category,
        amount: Math.round(random() * 50_000_000),
      },
      filial,
      id,
      new Date(createdMs),
    );

    // Cada acción ocurre entre 1 y 72 horas después de la anterior, sin pasar de "ahora".
    let at = createdMs;
    for (const action of PATH_TO[pickStatus(random)]) {
      at = Math.min(Math.floor(at + (1 + random() * 71) * 60 * 60 * 1000), now.getTime());
      const actor = action === 'confirm' || action === 'reject' ? filial : analista;
      request = applyAction(request, action, actor, new Date(at));
    }

    yield request;
  }
}
