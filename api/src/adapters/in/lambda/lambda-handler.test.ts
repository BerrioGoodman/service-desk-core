/**
 * Pruebas del adaptador Lambda con eventos reales de API Gateway (HTTP API, formato 2.0).
 * No repiten las reglas (ya las cubre app.test.ts): verifican que el evento se traduce bien
 * en ambos sentidos (método, ruta, query, cabeceras, cuerpo y código de estado).
 */
import type { APIGatewayProxyEventV2, Context } from 'aws-lambda';
import { monotonicFactory } from 'ulid';
import { beforeEach, describe, expect, it } from 'vitest';
import { createUseCases } from '../../../application/use-cases.js';
import { InMemoryRequestRepository } from '../../out/memory/in-memory-request-repository.js';
import { createLambdaHandler, type LambdaHandler } from './lambda-handler.js';

interface EventOptions {
  token?: string;
  query?: string;
  body?: object;
}

function apiGatewayEvent(method: string, path: string, { token, query = '', body }: EventOptions = {}): APIGatewayProxyEventV2 {
  return {
    version: '2.0',
    routeKey: '$default',
    rawPath: path,
    rawQueryString: query,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    requestContext: {
      accountId: '123456789012',
      apiId: 'api-id',
      domainName: 'api-id.execute-api.us-east-1.amazonaws.com',
      domainPrefix: 'api-id',
      http: { method, path, protocol: 'HTTP/1.1', sourceIp: '127.0.0.1', userAgent: 'vitest' },
      requestId: 'request-id',
      routeKey: '$default',
      stage: '$default',
      time: '19/Dec/2026:00:00:00 +0000',
      timeEpoch: 0,
    },
    body: body ? JSON.stringify(body) : undefined,
    isBase64Encoded: false,
  };
}

const context = {} as Context;
let handler: LambdaHandler;

beforeEach(() => {
  const useCases = createUseCases({
    repository: new InMemoryRequestRepository(),
    newId: monotonicFactory(),
    now: () => new Date(),
  });
  handler = createLambdaHandler(useCases);
});

async function invoke(method: string, path: string, options?: EventOptions) {
  const result = await handler(apiGatewayEvent(method, path, options), context);
  return { status: result.statusCode, body: JSON.parse(result.body ?? 'null') as Record<string, unknown> };
}

describe('Adaptador Lambda (API Gateway HTTP API)', () => {
  it('responde el health check sin token', async () => {
    const res = await invoke('GET', '/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('crea una solicitud con el cuerpo JSON del evento y la lista con la query', async () => {
    const created = await invoke('POST', '/api/requests', {
      token: 'demo-filial-a',
      body: { title: 'Pago a proveedor', description: 'Factura 123', category: 'COMPRAS', amount: 1500000 },
    });
    const listed = await invoke('GET', '/api/requests', { token: 'demo-filial-a', query: 'status=REGISTRADA&limit=5' });

    expect(created.status).toBe(201);
    expect(listed.status).toBe(200);
    expect(listed.body['items']).toEqual([expect.objectContaining({ id: created.body['id'], status: 'REGISTRADA' })]);
  });

  it('mantiene el aislamiento: otra filial recibe 404 aunque conozca el id', async () => {
    const created = await invoke('POST', '/api/requests', {
      token: 'demo-filial-a',
      body: { title: 'Pago a proveedor', description: 'Factura 123', category: 'COMPRAS', amount: 1500000 },
    });

    const res = await invoke('GET', `/api/requests/${String(created.body['id'])}`, { token: 'demo-filial-b' });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'NOT_FOUND', message: 'La solicitud no existe.' });
  });

  it('traduce los errores de regla de negocio igual que el servidor local', async () => {
    const created = await invoke('POST', '/api/requests', {
      token: 'demo-filial-a',
      body: { title: 'Pago a proveedor', description: 'Factura 123', category: 'COMPRAS', amount: 1500000 },
    });

    const res = await invoke('POST', `/api/requests/${String(created.body['id'])}/actions`, {
      token: 'demo-analista-a',
      body: { action: 'resolve' },
    });

    expect(res.status).toBe(409);
    expect(res.body['error']).toBe('INVALID_TRANSITION');
  });

  it('rechaza peticiones sin token', async () => {
    const res = await invoke('GET', '/api/requests');

    expect(res.status).toBe(401);
  });
});
