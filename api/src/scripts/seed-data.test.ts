import { describe, expect, it } from 'vitest';
import { REQUEST_STATUSES } from '../domain/request.js';
import { generateRequests } from './seed-data.js';

const NOW = new Date('2026-12-19T00:00:00.000Z');

describe('Generador de datos de prueba', () => {
  it('es determinista: la misma filial produce las mismas solicitudes', () => {
    const tenant = { tenantId: 'filial-x', count: 50 };

    expect([...generateRequests(tenant, NOW)]).toEqual([...generateRequests(tenant, NOW)]);
  });

  it('genera la cantidad pedida, todas de la filial y con ids únicos', () => {
    const requests = [...generateRequests({ tenantId: 'filial-x', count: 500 }, NOW)];

    expect(requests).toHaveLength(500);
    expect(requests.every((r) => r.tenantId === 'filial-x')).toBe(true);
    expect(new Set(requests.map((r) => r.id)).size).toBe(500);
  });

  it('cubre todos los estados y el historial es coherente con el estado actual', () => {
    const requests = [...generateRequests({ tenantId: 'filial-x', count: 500 }, NOW)];

    expect(new Set(requests.map((r) => r.status))).toEqual(new Set(REQUEST_STATUSES));
    for (const request of requests) {
      expect(request.history.at(-1)?.to ?? 'REGISTRADA').toBe(request.status);
      expect(request.version).toBe(request.history.length + 1);
    }
  });

  it('ninguna fecha queda en el futuro', () => {
    const requests = [...generateRequests({ tenantId: 'filial-x', count: 500 }, NOW)];

    expect(requests.every((r) => r.updatedAt <= NOW.toISOString())).toBe(true);
  });
});
