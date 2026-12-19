import { describe, expect, it } from 'vitest';
import { REQUEST_STATUSES, type RequestStatus } from './request.js';
import { WORKFLOW } from './workflow-definition.js';
import { isFinalStatus } from './workflow.js';

/**
 * Como el proceso es una tabla de datos, estas pruebas validan la tabla en sí:
 * si alguien la edita y deja un estado inalcanzable o un ciclo sin salida, fallan.
 */

const transitions = Object.values(WORKFLOW.transitions);

/** Estados a los que se puede llegar desde `start` siguiendo transiciones (recorrido en anchura). */
function reachableFrom(start: RequestStatus): Set<RequestStatus> {
  const visited = new Set<RequestStatus>([start]);
  const pending: RequestStatus[] = [start];
  for (let current = pending.shift(); current !== undefined; current = pending.shift()) {
    for (const { from, to } of transitions) {
      if (from === current && !visited.has(to)) {
        visited.add(to);
        pending.push(to);
      }
    }
  }
  return visited;
}

describe('Definición del proceso', () => {
  it('el estado inicial no es final', () => {
    expect(isFinalStatus(WORKFLOW.initial)).toBe(false);
  });

  it('el único estado final es CERRADA', () => {
    expect(REQUEST_STATUSES.filter(isFinalStatus)).toEqual(['CERRADA']);
  });

  it('todos los estados se pueden alcanzar desde el estado inicial', () => {
    expect([...reachableFrom(WORKFLOW.initial)].sort()).toEqual([...REQUEST_STATUSES].sort());
  });

  it('desde cualquier estado se puede llegar a un estado final (no hay ciclos sin salida)', () => {
    for (const status of REQUEST_STATUSES) {
      const reachable = [...reachableFrom(status)];
      expect(reachable.some(isFinalStatus), `desde ${status}`).toBe(true);
    }
  });
});
