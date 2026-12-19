import { describe, expect, it } from 'vitest';
import { DomainError } from './domain-error.js';
import type { Action, Actor, NewRequestInput, ServiceRequest } from './request.js';
import { applyAction, createRequest } from './workflow.js';

const filial: Actor = { userId: 'ana@filial-a', tenantId: 'filial-a', role: 'FILIAL' };
const analista: Actor = { userId: 'luis@centro', tenantId: 'filial-a', role: 'ANALISTA' };
const input: NewRequestInput = { title: 'Pago a proveedor', description: 'Factura 123', category: 'COMPRAS' };
const NOW = new Date('2026-12-19T10:00:00.000Z');

/** Congela la solicitud y su historial: si el código intentara mutarla, la prueba fallaría. */
function frozen(request: ServiceRequest): ServiceRequest {
  Object.freeze(request.history);
  return Object.freeze(request);
}

function nueva(): ServiceRequest {
  return frozen(createRequest(input, filial, 'req-1', NOW));
}

/** Lleva una solicitud nueva hasta la etapa pedida siguiendo el camino válido. */
function enEtapa(status: 'EN_ATENCION' | 'RESUELTA' | 'CERRADA'): ServiceRequest {
  let request = applyAction(nueva(), 'start', analista, NOW);
  if (status === 'EN_ATENCION') return frozen(request);
  request = applyAction(request, 'resolve', analista, NOW);
  if (status === 'RESUELTA') return frozen(request);
  return frozen(applyAction(request, 'confirm', filial, NOW));
}

/** Ejecuta la acción esperando un DomainError y lo devuelve para revisar código y mensaje. */
function rechazo(request: ServiceRequest, action: string, actor: Actor): DomainError {
  try {
    applyAction(request, action, actor, NOW);
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
  throw new Error(`Se esperaba que "${action}" fuera rechazada y se aceptó`);
}

describe('Registro de una solicitud', () => {
  it('una solicitud nueva queda en la primera etapa del proceso (REGISTRADA)', () => {
    const request = nueva();

    expect(request.status).toBe('REGISTRADA');
    expect(request.version).toBe(1);
    expect(request.tenantId).toBe('filial-a');
    expect(request.history).toEqual([]);
  });

  it('la filial de la solicitud es la del usuario que la registra', () => {
    const otra: Actor = { ...filial, tenantId: 'filial-b' };

    expect(createRequest(input, otra, 'req-2', NOW).tenantId).toBe('filial-b');
  });

  it('un analista no puede registrar solicitudes', () => {
    expect(() => createRequest(input, analista, 'req-1', NOW)).toThrowError(
      expect.objectContaining({ code: 'FORBIDDEN_ACTION' }),
    );
  });

  it('rechaza un título vacío con un mensaje claro', () => {
    expect(() => createRequest({ ...input, title: '   ' }, filial, 'req-1', NOW)).toThrowError(
      'El título de la solicitud es obligatorio.',
    );
  });

  it('rechaza un monto negativo', () => {
    expect(() => createRequest({ ...input, amount: -5 }, filial, 'req-1', NOW)).toThrowError(
      expect.objectContaining({ code: 'VALIDATION' }),
    );
  });
});

describe('Avance por el proceso acordado', () => {
  it('recorre el camino completo: REGISTRADA → EN_ATENCION → RESUELTA → CERRADA', () => {
    const atendida = applyAction(nueva(), 'start', analista, NOW);
    const resuelta = applyAction(atendida, 'resolve', analista, NOW);
    const cerrada = applyAction(resuelta, 'confirm', filial, NOW);

    expect([atendida.status, resuelta.status, cerrada.status]).toEqual(['EN_ATENCION', 'RESUELTA', 'CERRADA']);
    expect(cerrada.version).toBe(4);
  });

  it('registra cada cambio en el historial con quién y cuándo', () => {
    const atendida = applyAction(nueva(), 'start', analista, NOW);

    expect(atendida.history).toEqual([
      { from: 'REGISTRADA', to: 'EN_ATENCION', action: 'start', by: 'luis@centro', at: NOW.toISOString() },
    ]);
  });

  it.each<[string, () => ServiceRequest, Action, Actor]>([
    ['resolver una solicitud REGISTRADA', nueva, 'resolve', analista],
    ['confirmar una solicitud REGISTRADA', nueva, 'confirm', filial],
    ['confirmar una solicitud EN_ATENCION', () => enEtapa('EN_ATENCION'), 'confirm', filial],
    ['rechazar una solicitud EN_ATENCION', () => enEtapa('EN_ATENCION'), 'reject', filial],
    ['iniciar de nuevo una solicitud EN_ATENCION', () => enEtapa('EN_ATENCION'), 'start', analista],
    ['volver a resolver una solicitud RESUELTA', () => enEtapa('RESUELTA'), 'resolve', analista],
  ])('no permite saltarse etapas: %s', (_caso, preparar, action, actor) => {
    const error = rechazo(preparar(), action, actor);

    expect(error.code).toBe('INVALID_TRANSITION');
    expect(error.message).toMatch(/solo aplica cuando está en estado/);
  });
});

describe('Confirmación de la solución', () => {
  it('la filial confirma la solución y la solicitud se cierra', () => {
    const cerrada = applyAction(enEtapa('RESUELTA'), 'confirm', filial, NOW);

    expect(cerrada.status).toBe('CERRADA');
  });

  it('un analista no puede confirmar la solución', () => {
    const error = rechazo(enEtapa('RESUELTA'), 'confirm', analista);

    expect(error.code).toBe('FORBIDDEN_ACTION');
    expect(error.message).toBe('Solo la filial puede confirmar la solución de una solicitud.');
  });

  it('la filial no puede atender ni resolver: eso le toca al analista', () => {
    expect(rechazo(nueva(), 'start', filial).code).toBe('FORBIDDEN_ACTION');
    expect(rechazo(enEtapa('EN_ATENCION'), 'resolve', filial).code).toBe('FORBIDDEN_ACTION');
  });
});

describe('Filial no conforme', () => {
  it('si la filial rechaza la solución, la solicitud vuelve a atención', () => {
    const reabierta = applyAction(enEtapa('RESUELTA'), 'reject', filial, NOW);

    expect(reabierta.status).toBe('EN_ATENCION');
  });

  it('tras el rechazo, el analista puede volver a resolverla', () => {
    const reabierta = applyAction(enEtapa('RESUELTA'), 'reject', filial, NOW);

    expect(applyAction(reabierta, 'resolve', analista, NOW).status).toBe('RESUELTA');
  });

  it('un analista no puede rechazar la solución en nombre de la filial', () => {
    expect(rechazo(enEtapa('RESUELTA'), 'reject', analista).code).toBe('FORBIDDEN_ACTION');
  });
});

describe('Solicitud cerrada', () => {
  it.each<[Action, Actor]>([
    ['start', analista],
    ['resolve', analista],
    ['confirm', filial],
    ['reject', filial],
  ])('no admite la acción "%s"', (action, actor) => {
    const error = rechazo(enEtapa('CERRADA'), action, actor);

    expect(error.code).toBe('REQUEST_CLOSED');
    expect(error.message).toBe('La solicitud está cerrada y no admite cambios.');
  });
});

describe('Intentos inválidos', () => {
  it('la solicitud queda exactamente como estaba', () => {
    const original = enEtapa('EN_ATENCION');
    const copia = structuredClone(original);

    rechazo(original, 'confirm', filial);
    rechazo(original, 'resolve', filial);
    rechazo(original, 'start', analista);

    expect(original).toEqual(copia);
  });

  it('una acción que no existe se rechaza indicando las válidas', () => {
    const error = rechazo(nueva(), 'close', analista);

    expect(error.code).toBe('UNKNOWN_ACTION');
    expect(error.message).toContain('start, resolve, confirm, reject');
  });

  it('una acción válida no modifica la solicitud original, devuelve una nueva', () => {
    const original = nueva();
    const atendida = applyAction(original, 'start', analista, NOW);

    expect(original.status).toBe('REGISTRADA');
    expect(atendida).not.toBe(original);
  });
});
