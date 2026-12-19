/**
 * Pruebas de contrato del puerto RequestRepository. Es una sola batería que se ejecuta contra
 * cada adaptador (memoria y DynamoDB) y demuestra que se comportan igual.
 *
 * Vive en src/testing/ porque es código solo de pruebas: el build de producción excluye esta carpeta.
 * No termina en .test.ts a propósito: Vitest no la ejecuta sola, la invocan los archivos de
 * prueba de cada adaptador pasándole cómo crear su repositorio (como una clase de pruebas
 * abstracta en xUnit que heredan las pruebas de cada implementación).
 */
import { randomUUID } from 'node:crypto';
import { monotonicFactory } from 'ulid';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ConcurrencyError,
  InvalidCursorError,
  type RequestRepository,
} from '../application/ports/request-repository.js';
import type { Actor, ServiceRequest } from '../domain/request.js';
import { applyAction, createRequest } from '../domain/workflow.js';

const nextId = monotonicFactory();

/** Cada prueba usa filiales nuevas: así comparten tabla en DynamoDB sin pisarse. */
function newTenant(): string {
  return `t-${randomUUID()}`;
}

function filialOf(tenantId: string): Actor {
  return { userId: `user@${tenantId}`, tenantId, role: 'FILIAL' };
}

function analistaOf(tenantId: string): Actor {
  return { userId: `analista@${tenantId}`, tenantId, role: 'ANALISTA' };
}

function newRequest(tenantId: string, title = 'Solicitud de prueba'): ServiceRequest {
  return createRequest({ title, description: 'detalle', category: 'COMPRAS' }, filialOf(tenantId), nextId());
}

async function listAll(repo: RequestRepository, tenantId: string, limit: number, status?: ServiceRequest['status']) {
  const pages: ServiceRequest[][] = [];
  let cursor: string | undefined;
  do {
    const page = await repo.list(tenantId, { limit, ...(status && { status }), ...(cursor && { cursor }) });
    pages.push([...page.items]);
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return pages;
}

export function describeRequestRepositoryContract(name: string, makeRepository: () => Promise<RequestRepository>) {
  describe(`Contrato RequestRepository: ${name}`, () => {
    let repo: RequestRepository;

    beforeEach(async () => {
      repo = await makeRepository();
    });

    describe('creación y consulta', () => {
      it('guarda una solicitud y la devuelve igual al consultarla por id', async () => {
        const tenant = newTenant();
        const request = newRequest(tenant);

        await repo.create(tenant, request);

        expect(await repo.getById(tenant, request.id)).toEqual(request);
      });

      it('devuelve undefined si la solicitud no existe', async () => {
        expect(await repo.getById(newTenant(), nextId())).toBeUndefined();
      });

      it('no permite crear dos veces el mismo id en la filial', async () => {
        const tenant = newTenant();
        const request = newRequest(tenant);
        await repo.create(tenant, request);

        await expect(repo.create(tenant, request)).rejects.toThrow();
      });
    });

    describe('listado', () => {
      it('lista las solicitudes de la filial, más recientes primero', async () => {
        const tenant = newTenant();
        const primera = newRequest(tenant, 'primera');
        const segunda = newRequest(tenant, 'segunda');
        await repo.create(tenant, primera);
        await repo.create(tenant, segunda);

        const page = await repo.list(tenant, { limit: 10 });

        expect(page.items.map((r) => r.title)).toEqual(['segunda', 'primera']);
        expect(page.nextCursor).toBeUndefined();
      });

      it('una filial sin solicitudes recibe una página vacía', async () => {
        const page = await repo.list(newTenant(), { limit: 10 });

        expect(page.items).toEqual([]);
        expect(page.nextCursor).toBeUndefined();
      });

      it('pagina con cursor sin repetir ni perder solicitudes', async () => {
        const tenant = newTenant();
        const created: ServiceRequest[] = [];
        for (let i = 0; i < 7; i++) {
          const request = newRequest(tenant, `solicitud ${i}`);
          created.push(request);
          await repo.create(tenant, request);
        }

        const pages = await listAll(repo, tenant, 3);

        expect(pages[0]).toHaveLength(3);
        expect(pages.flat().map((r) => r.id)).toEqual(created.map((r) => r.id).reverse());
      });

      it('filtra por estado y el filtro refleja los cambios de estado', async () => {
        const tenant = newTenant();
        const pendiente = newRequest(tenant, 'pendiente');
        const atendida = newRequest(tenant, 'atendida');
        await repo.create(tenant, pendiente);
        await repo.create(tenant, atendida);

        await repo.save(tenant, applyAction(atendida, 'start', analistaOf(tenant)), atendida.version);

        const registradas = await repo.list(tenant, { limit: 10, status: 'REGISTRADA' });
        const enAtencion = await repo.list(tenant, { limit: 10, status: 'EN_ATENCION' });
        expect(registradas.items.map((r) => r.title)).toEqual(['pendiente']);
        expect(enAtencion.items.map((r) => r.title)).toEqual(['atendida']);
      });

      it('pagina también dentro de un filtro de estado', async () => {
        const tenant = newTenant();
        for (let i = 0; i < 5; i++) {
          await repo.create(tenant, newRequest(tenant));
        }

        const pages = await listAll(repo, tenant, 2, 'REGISTRADA');

        expect(pages.flat()).toHaveLength(5);
      });

      it('rechaza un cursor que no es válido', async () => {
        await expect(repo.list(newTenant(), { limit: 10, cursor: 'no-es-un-cursor' })).rejects.toBeInstanceOf(
          InvalidCursorError,
        );
      });
    });

    describe('actualización con bloqueo optimista', () => {
      it('guarda el cambio cuando la versión esperada coincide', async () => {
        const tenant = newTenant();
        const request = newRequest(tenant);
        await repo.create(tenant, request);
        const atendida = applyAction(request, 'start', analistaOf(tenant));

        await repo.save(tenant, atendida, request.version);

        expect(await repo.getById(tenant, request.id)).toEqual(atendida);
      });

      it('rechaza el cambio si otra operación lo modificó antes, y no pisa lo guardado', async () => {
        const tenant = newTenant();
        const request = newRequest(tenant);
        await repo.create(tenant, request);
        const primeraEscritura = applyAction(request, 'start', analistaOf(tenant));
        await repo.save(tenant, primeraEscritura, request.version);

        // Segunda escritura basada en la misma lectura vieja (versión 1).
        const escrituraVieja = applyAction(request, 'start', analistaOf(tenant));
        await expect(repo.save(tenant, escrituraVieja, request.version)).rejects.toBeInstanceOf(ConcurrencyError);

        expect(await repo.getById(tenant, request.id)).toEqual(primeraEscritura);
      });
    });

    describe('aislamiento entre filiales', () => {
      it('una filial no puede consultar por id una solicitud de otra', async () => {
        const filialA = newTenant();
        const filialB = newTenant();
        const deA = newRequest(filialA);
        await repo.create(filialA, deA);

        expect(await repo.getById(filialB, deA.id)).toBeUndefined();
      });

      it('el listado de una filial no incluye solicitudes de otra', async () => {
        const filialA = newTenant();
        const filialB = newTenant();
        await repo.create(filialA, newRequest(filialA));
        await repo.create(filialB, newRequest(filialB, 'propia de B'));

        const page = await repo.list(filialB, { limit: 10 });

        expect(page.items.map((r) => r.title)).toEqual(['propia de B']);
      });

      it('una filial no puede usar el cursor de otra para leer sus datos', async () => {
        const filialA = newTenant();
        const filialB = newTenant();
        await repo.create(filialA, newRequest(filialA));
        await repo.create(filialA, newRequest(filialA));
        const { nextCursor } = await repo.list(filialA, { limit: 1 });
        expect(nextCursor).toBeDefined();

        await expect(repo.list(filialB, { limit: 1, cursor: nextCursor as string })).rejects.toBeInstanceOf(
          InvalidCursorError,
        );
      });

      it('una filial no puede modificar una solicitud de otra, aunque conozca su id y versión', async () => {
        const filialA = newTenant();
        const filialB = newTenant();
        const deA = newRequest(filialA);
        await repo.create(filialA, deA);

        // B arma una "copia" con su propia filial y el id de A: debe fallar sin crear ni tocar nada.
        const intento = { ...applyAction(deA, 'start', analistaOf(filialA)), tenantId: filialB };
        await expect(repo.save(filialB, intento, deA.version)).rejects.toBeInstanceOf(ConcurrencyError);

        expect(await repo.getById(filialA, deA.id)).toEqual(deA);
        expect(await repo.getById(filialB, deA.id)).toBeUndefined();
      });

      it('rechaza guardar una solicitud con una filial distinta a la indicada', async () => {
        const filialA = newTenant();
        const deA = newRequest(filialA);

        await expect(repo.create(newTenant(), deA)).rejects.toThrow(/no pertenece a la filial/);
      });
    });
  });
}
