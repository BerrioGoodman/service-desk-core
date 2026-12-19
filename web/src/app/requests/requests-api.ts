import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type { RequestDetail, RequestPage, RequestStatus } from './request.model';

export interface ListParams {
  readonly status?: RequestStatus;
  readonly cursor?: string;
  readonly limit?: number;
}

export const PAGE_SIZE = 20;

/**
 * Acceso a la API de solicitudes. No agrega el token: eso lo hace el interceptor de sesión,
 * así ningún servicio puede olvidarlo.
 */
@Injectable({ providedIn: 'root' })
export class RequestsApi {
  private readonly http = inject(HttpClient);

  list({ status, cursor, limit = PAGE_SIZE }: ListParams = {}): Observable<RequestPage> {
    let params = new HttpParams().set('limit', limit);
    if (status) params = params.set('status', status);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<RequestPage>('/api/requests', { params });
  }

  get(id: string): Observable<RequestDetail> {
    return this.http.get<RequestDetail>(`/api/requests/${encodeURIComponent(id)}`);
  }
}
