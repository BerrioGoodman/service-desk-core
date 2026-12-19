/**
 * Pruebas de la API completa por HTTP (supertest), con el repositorio en memoria:
 * recorren middleware de autenticación, validación, casos de uso, dominio y traducción de errores.
 */
import { monotonicFactory } from 'ulid';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryRequestRepository } from '../../out/memory/in-memory-request-repository.js';
import { ConcurrencyError, type RequestRepository } from '../../../application/ports/request-repository.js';
import { createUseCases } from '../../../application/use-cases.js';
import { createApp } from './app.js';

const FILIAL_A = 'Bearer demo-filial-a';
const FILIAL_B = 'Bearer demo-filial-b';
const FILIAL_C = 'Bearer demo-filial-c';
const ANALISTA_A = 'Bearer demo-analista-a';
const ANALISTA_B = 'Bearer demo-analista-b';
const ID_INEXISTENTE = '01JFZZZZZZZZZZZZZZZZZZZZZZ';

const nuevaSolicitud = { title: 'Pago a proveedor', description: 'Factura 123', category: 'COMPRAS', amount: 1500000 };

function buildApp(repository: RequestRepository = new InMemoryRequestRepository()) {
  return createApp(createUseCases({ repository, newId: monotonicFactory(), now: () => new Date() }));
}

let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  app = buildApp();
});

async function registrar(auth: string, body: object = nuevaSolicitud) {
  const res = await request(app).post('/api/requests').set('Authorization', auth).send(body);
  expect(res.status).toBe(201);
  return res.body as { id: string; status: string };
}

function accion(auth: string, id: string, action: string) {
  return request(app).post(`/api/requests/${id}/actions`).set('Authorization', auth).send({ action });
}

describe('Autenticación', () => {
  it('rechaza peticiones sin token', async () => {
    const res = await request(app).get('/api/requests');

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('UNAUTHENTICATED');
  });

  it('rechaza un token desconocido', async () => {
    const res = await request(app).get('/api/requests').set('Authorization', 'Bearer inventado');

    expect(res.status).toBe(401);
  });

  it('el health check responde sin token', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
  });
});

describe('Registro y consulta de una solicitud', () => {
  it('la filial registra una solicitud y queda en REGISTRADA', async () => {
    const res = await request(app).post('/api/requests').set('Authorization', FILIAL_A).send(nuevaSolicitud);

    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/requests/${res.body.id}`);
    expect(res.body).toMatchObject({ title: 'Pago a proveedor', status: 'REGISTRADA', history: [] });
  });

  it('valida el cuerpo y reporta todos los campos inválidos', async () => {
    const res = await request(app)
      .post('/api/requests')
      .set('Authorization', FILIAL_A)
      .send({ title: '  ', category: 'VIAJES' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('VALIDATION');
    expect(res.body.details.map((d: { field: string }) => d.field).sort()).toEqual(['category', 'title']);
  });

  it('rechaza un cuerpo que no es JSON válido', async () => {
    const res = await request(app)
      .post('/api/requests')
      .set('Authorization', FILIAL_A)
      .set('Content-Type', 'application/json')
      .send('{ no es json');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('INVALID_JSON');
  });

  it('un analista no puede registrar solicitudes', async () => {
    const res = await request(app).post('/api/requests').set('Authorization', ANALISTA_A).send(nuevaSolicitud);

    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Solo la filial puede registrar solicitudes.');
  });

  it('consulta una solicitud por id con su estado e historial', async () => {
    const { id } = await registrar(FILIAL_A);
    await accion(ANALISTA_A, id, 'start');

    const res = await request(app).get(`/api/requests/${id}`).set('Authorization', FILIAL_A);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('EN_ATENCION');
    expect(res.body.history).toHaveLength(1);
  });

  it('responde 404 si la solicitud no existe', async () => {
    const res = await request(app).get(`/api/requests/${ID_INEXISTENTE}`).set('Authorization', FILIAL_A);

    expect(res.status).toBe(404);
  });
});

describe('Listado (Problema 1)', () => {
  it('lista las solicitudes de la filial con su estado actual, más recientes primero', async () => {
    const primera = await registrar(FILIAL_A, { ...nuevaSolicitud, title: 'primera' });
    await registrar(FILIAL_A, { ...nuevaSolicitud, title: 'segunda' });
    await accion(ANALISTA_A, primera.id, 'start');

    const res = await request(app).get('/api/requests').set('Authorization', FILIAL_A);

    expect(res.status).toBe(200);
    expect(res.body.items.map((r: { title: string; status: string }) => [r.title, r.status])).toEqual([
      ['segunda', 'REGISTRADA'],
      ['primera', 'EN_ATENCION'],
    ]);
    expect(res.body.nextCursor).toBeNull();
  });

  it('filtra por estado', async () => {
    const atendida = await registrar(FILIAL_A);
    await registrar(FILIAL_A);
    await accion(ANALISTA_A, atendida.id, 'start');

    const res = await request(app).get('/api/requests?status=EN_ATENCION').set('Authorization', FILIAL_A);

    expect(res.body.items.map((r: { id: string }) => r.id)).toEqual([atendida.id]);
  });

  it('una filial sin solicitudes recibe una lista vacía, no un error', async () => {
    const res = await request(app).get('/api/requests').set('Authorization', FILIAL_C);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], nextCursor: null });
  });

  it('pagina con cursor', async () => {
    for (let i = 0; i < 3; i++) await registrar(FILIAL_A);

    const primera = await request(app).get('/api/requests?limit=2').set('Authorization', FILIAL_A);
    const segunda = await request(app)
      .get('/api/requests')
      .query({ limit: 2, cursor: primera.body.nextCursor })
      .set('Authorization', FILIAL_A);

    expect(primera.body.items).toHaveLength(2);
    expect(segunda.body.items).toHaveLength(1);
    expect(segunda.body.nextCursor).toBeNull();
  });

  it('rechaza parámetros inválidos', async () => {
    const estado = await request(app).get('/api/requests?status=ABIERTA').set('Authorization', FILIAL_A);
    const limite = await request(app).get('/api/requests?limit=5000').set('Authorization', FILIAL_A);
    const cursor = await request(app).get('/api/requests?cursor=basura').set('Authorization', FILIAL_A);

    expect([estado.status, limite.status, cursor.status]).toEqual([400, 400, 400]);
    expect(cursor.body.error).toBe('INVALID_CURSOR');
  });

  it('el listado no expone datos internos', async () => {
    await registrar(FILIAL_A);

    const res = await request(app).get('/api/requests').set('Authorization', FILIAL_A);

    expect(res.body.items[0]).not.toHaveProperty('tenantId');
    expect(res.body.items[0]).not.toHaveProperty('version');
  });
});

describe('Proceso por HTTP (Problema 2)', () => {
  it('recorre el proceso completo con el rol correcto en cada paso', async () => {
    const { id } = await registrar(FILIAL_A);

    expect((await accion(ANALISTA_A, id, 'start')).body.status).toBe('EN_ATENCION');
    expect((await accion(ANALISTA_A, id, 'resolve')).body.status).toBe('RESUELTA');
    expect((await accion(FILIAL_A, id, 'confirm')).body.status).toBe('CERRADA');
  });

  it('un salto de etapa se rechaza con 409, mensaje claro y la solicitud queda igual', async () => {
    const { id } = await registrar(FILIAL_A);

    const res = await accion(ANALISTA_A, id, 'resolve');
    const despues = await request(app).get(`/api/requests/${id}`).set('Authorization', FILIAL_A);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: 'INVALID_TRANSITION',
      message:
        'No se puede resolver una solicitud en estado REGISTRADA: esa acción solo aplica cuando está en estado EN_ATENCION.',
    });
    expect(despues.body.status).toBe('REGISTRADA');
  });

  it('el analista no puede confirmar: 403 con el motivo', async () => {
    const { id } = await registrar(FILIAL_A);
    await accion(ANALISTA_A, id, 'start');
    await accion(ANALISTA_A, id, 'resolve');

    const res = await accion(ANALISTA_A, id, 'confirm');

    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Solo la filial puede confirmar la solución de una solicitud.');
  });

  it('la filial no conforme devuelve la solicitud a atención', async () => {
    const { id } = await registrar(FILIAL_A);
    await accion(ANALISTA_A, id, 'start');
    await accion(ANALISTA_A, id, 'resolve');

    const res = await accion(FILIAL_A, id, 'reject');

    expect(res.body.status).toBe('EN_ATENCION');
  });

  it('una solicitud cerrada no admite cambios', async () => {
    const { id } = await registrar(FILIAL_A);
    await accion(ANALISTA_A, id, 'start');
    await accion(ANALISTA_A, id, 'resolve');
    await accion(FILIAL_A, id, 'confirm');

    const res = await accion(FILIAL_A, id, 'reject');

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('REQUEST_CLOSED');
  });

  it('una acción que no existe responde 400', async () => {
    const { id } = await registrar(FILIAL_A);

    const res = await accion(ANALISTA_A, id, 'cerrar');

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('UNKNOWN_ACTION');
  });

  it('si otra operación cambió la solicitud al mismo tiempo, responde 409 CONFLICT', async () => {
    const repository = new InMemoryRequestRepository();
    repository.save = async (_tenantId, req) => {
      throw new ConcurrencyError(req.id);
    };
    app = buildApp(repository);
    const { id } = await registrar(FILIAL_A);

    const res = await accion(ANALISTA_A, id, 'start');

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('CONFLICT');
  });
});

describe('Aislamiento entre filiales (Problema 3)', () => {
  it('una filial no ve en su listado las solicitudes de otra', async () => {
    await registrar(FILIAL_A);
    const propia = await registrar(FILIAL_B);

    const res = await request(app).get('/api/requests').set('Authorization', FILIAL_B);

    expect(res.body.items.map((r: { id: string }) => r.id)).toEqual([propia.id]);
  });

  it('consultar una solicitud ajena responde exactamente igual que una inexistente', async () => {
    const deA = await registrar(FILIAL_A);

    const ajena = await request(app).get(`/api/requests/${deA.id}`).set('Authorization', FILIAL_B);
    const inexistente = await request(app).get(`/api/requests/${ID_INEXISTENTE}`).set('Authorization', FILIAL_B);

    expect(ajena.status).toBe(404);
    expect({ status: ajena.status, body: ajena.body }).toEqual({ status: inexistente.status, body: inexistente.body });
  });

  it('modificar una solicitud ajena responde igual que una inexistente y no la cambia', async () => {
    const deA = await registrar(FILIAL_A);

    const ajena = await accion(ANALISTA_B, deA.id, 'start');
    const inexistente = await accion(ANALISTA_B, ID_INEXISTENTE, 'start');
    const enA = await request(app).get(`/api/requests/${deA.id}`).set('Authorization', FILIAL_A);

    expect(ajena.status).toBe(404);
    expect(ajena.body).toEqual(inexistente.body);
    expect(enA.body.status).toBe('REGISTRADA');
    expect(enA.body.history).toEqual([]);
  });

  it('un id con formato inválido también responde como inexistente', async () => {
    const res = await request(app).get('/api/requests/no-es-un-id').set('Authorization', FILIAL_B);

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('La solicitud no existe.');
  });

  it('enviar otra filial en el cuerpo no tiene efecto: la filial sale del token', async () => {
    const creada = await registrar(FILIAL_B, { ...nuevaSolicitud, tenantId: 'filial-a' });

    const enA = await request(app).get(`/api/requests/${creada.id}`).set('Authorization', FILIAL_A);
    const enB = await request(app).get(`/api/requests/${creada.id}`).set('Authorization', FILIAL_B);

    expect(enA.status).toBe(404);
    expect(enB.status).toBe(200);
  });

  it('una filial no puede usar el cursor de otra', async () => {
    for (let i = 0; i < 3; i++) await registrar(FILIAL_A);
    const { body } = await request(app).get('/api/requests?limit=1').set('Authorization', FILIAL_A);

    const res = await request(app)
      .get('/api/requests')
      .query({ cursor: body.nextCursor })
      .set('Authorization', FILIAL_B);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('INVALID_CURSOR');
  });
});

describe('Errores inesperados', () => {
  it('responden 500 sin filtrar detalles internos', async () => {
    const repository = new InMemoryRequestRepository();
    repository.list = async () => {
      throw new Error('conexión a la base caída: host=10.0.0.5');
    };
    app = buildApp(repository);
    const originalError = console.error;
    console.error = () => undefined; // el error se registra a propósito; no ensuciar la salida

    const res = await request(app).get('/api/requests').set('Authorization', FILIAL_A);
    console.error = originalError;

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('10.0.0.5');
  });
});
