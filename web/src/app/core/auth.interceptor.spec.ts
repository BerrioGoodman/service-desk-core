import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { authInterceptor } from './auth.interceptor';
import { Session } from './session';

describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('agrega el token del usuario activo a las peticiones de la API', () => {
    TestBed.inject(Session).select('demo-analista-b');

    http.get('/api/requests').subscribe();

    expect(backend.expectOne('/api/requests').request.headers.get('Authorization')).toBe('Bearer demo-analista-b');
  });

  it('no envía el token a otros destinos', () => {
    http.get('https://example.com/data').subscribe();

    expect(backend.expectOne('https://example.com/data').request.headers.has('Authorization')).toBeFalse();
  });

  it('recuerda el usuario elegido al recargar la página', () => {
    TestBed.inject(Session).select('demo-filial-c');

    expect(localStorage.getItem('service-desk.user')).toBe('demo-filial-c');
  });
});
