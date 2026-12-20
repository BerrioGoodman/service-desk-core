import { registerLocaleData } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from '@angular/common/http/testing';
import localeEsCo from '@angular/common/locales/es-CO';
import { LOCALE_ID, provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { authInterceptor } from '../../core/auth.interceptor';
import { Session } from '../../core/session';
import type { RequestDetail, RequestPage, RequestSummary } from '../request.model';
import { RequestsPage } from './requests-page';

const ID = '01KCDQ5Z8M7X2N4P6R8T0V2W4Y';

function summary(overrides: Partial<RequestSummary> = {}): RequestSummary {
  return {
    id: ID,
    title: 'Pago a proveedor',
    category: 'COMPRAS',
    status: 'EN_ATENCION',
    amount: 1_500_000,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    ...overrides,
  };
}

function page(items: RequestSummary[], nextCursor: string | null = null): RequestPage {
  return { items, nextCursor };
}

describe('RequestsPage', () => {
  let fixture: ComponentFixture<RequestsPage>;
  let http: HttpTestingController;
  let el: HTMLElement;

  beforeEach(() => {
    localStorage.clear(); // usuario por defecto: filial A
    registerLocaleData(localeEsCo);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: LOCALE_ID, useValue: 'es-CO' },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RequestsPage);
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function expectList(): TestRequest {
    return http.expectOne((req) => req.url === '/api/requests');
  }

  function render(): void {
    fixture.detectChanges();
  }

  function query(testId: string): HTMLElement | null {
    return el.querySelector(`[data-testid="${testId}"]`);
  }

  /** Simula que el router entrega ?estado= en la URL (withComponentInputBinding). */
  function navigateWithStatus(value: string): void {
    fixture.componentRef.setInput('estado', value);
    render();
  }

  function searchFor(id: string): void {
    const input = query('search-input') as HTMLInputElement;
    input.value = id;
    input.dispatchEvent(new Event('input'));
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
  }

  it('muestra un aviso mientras carga', () => {
    expect(query('loading')?.textContent).toContain('Cargando tus solicitudes');
    expectList().flush(page([]));
  });

  it('muestra las solicitudes de la filial con su estado actual', () => {
    const req = expectList();
    expect(req.request.headers.get('Authorization')).toBe('Bearer demo-filial-a');
    expect(req.request.params.get('limit')).toBe('20');

    req.flush(page([summary(), summary({ id: '01KCDQ5Z8M7X2N4P6R8T0V2W4Z', title: 'Certificado', status: 'CERRADA' })]));
    render();

    const rows = el.querySelectorAll('[data-testid="request-row"]');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('En atención');
    expect(rows[1].textContent).toContain('Cerrada');
  });

  it('indica con claridad cuando la filial no tiene solicitudes', () => {
    expectList().flush(page([]));
    render();

    expect(query('empty')?.textContent).toContain('todavía no tiene solicitudes');
  });

  it('filtra por el estado de la URL y explica cuando no hay resultados en ese estado', () => {
    expectList().flush(page([summary()]));
    render();

    navigateWithStatus('CERRADA');
    const req = expectList();
    expect(req.request.params.get('status')).toBe('CERRADA');
    req.flush(page([]));
    render();

    expect(query('empty')?.textContent).toContain('No tienes solicitudes en estado Cerrada');
    expect(query('status-card')?.getAttribute('href')).toBe('/?estado=REGISTRADA');
    expect(el.querySelector('[data-testid="status-card"][aria-current="true"]')?.textContent).toContain('Cerrada');
  });

  it('ignora un estado desconocido en la URL y muestra todas las solicitudes', () => {
    expectList().flush(page([]));
    navigateWithStatus('CERRADA');
    expectList().flush(page([]));

    navigateWithStatus('INVENTADO');
    const req = expectList();
    expect(req.request.params.has('status')).toBeFalse();
    req.flush(page([summary()]));
    render();

    expect(el.querySelectorAll('[data-testid="request-row"]')).toHaveSize(1);
  });

  it('indica con claridad cuando la consulta falla y permite reintentar', () => {
    expectList().flush(
      { error: 'INTERNAL', message: 'Ocurrió un error inesperado. Inténtalo de nuevo.' },
      { status: 500, statusText: 'Internal Server Error' },
    );
    render();

    expect(query('list-error')?.textContent).toContain('No pudimos cargar tus solicitudes');
    expect(query('list-error')?.textContent).toContain('Ocurrió un error inesperado');

    (query('list-error')?.querySelector('button') as HTMLButtonElement).click();
    expectList().flush(page([summary()]));
    render();

    expect(query('list-error')).toBeNull();
    expect(el.querySelectorAll('[data-testid="request-row"]')).toHaveSize(1);
  });

  it('distingue cuando no hay conexión con el servidor', () => {
    expectList().error(new ProgressEvent('error'));
    render();

    expect(query('list-error')?.textContent).toContain('No pudimos conectar con el servidor');
  });

  it('carga más solicitudes con el cursor de la página anterior', () => {
    expectList().flush(page([summary()], 'cursor-1'));
    render();

    (el.querySelector('.list-footer button') as HTMLButtonElement).click();
    const req = expectList();
    expect(req.request.params.get('cursor')).toBe('cursor-1');
    req.flush(page([summary({ id: '01KCDQ5Z8M7X2N4P6R8T0V2W50' })]));
    render();

    expect(el.querySelectorAll('[data-testid="request-row"]')).toHaveSize(2);
    expect(el.querySelector('.list-footer button')).toBeNull();
  });

  it('encuentra una solicitud por número y muestra su historial', () => {
    expectList().flush(page([]));
    render();

    searchFor(ID.toLowerCase());
    const detail: RequestDetail = {
      ...summary(),
      description: 'Factura 123',
      createdBy: 'ana@filial-a',
      history: [{ from: 'REGISTRADA', to: 'EN_ATENCION', action: 'start', by: 'luis@centro', at: '2026-12-02T10:00:00.000Z' }],
    };
    http.expectOne(`/api/requests/${ID}`).flush(detail);
    render();

    expect(el.querySelector('app-request-detail')?.textContent).toContain('Pago a proveedor');
    expect(el.querySelector('app-request-detail')?.textContent).toContain('Atención iniciada');
  });

  it('avisa cuando el número buscado no existe en la filial', () => {
    expectList().flush(page([]));
    render();

    searchFor(ID);
    http
      .expectOne(`/api/requests/${ID}`)
      .flush({ error: 'NOT_FOUND', message: 'La solicitud no existe.' }, { status: 404, statusText: 'Not Found' });
    render();

    expect(query('not-found')?.textContent).toContain('No encontramos una solicitud con ese número en tu filial');
  });

  it('al cambiar de usuario recarga con el token de la otra filial', () => {
    expectList().flush(page([summary()]));
    render();

    TestBed.inject(Session).select('demo-filial-b');
    render();

    const req = expectList();
    expect(req.request.headers.get('Authorization')).toBe('Bearer demo-filial-b');
    req.flush(page([]));
  });
});
