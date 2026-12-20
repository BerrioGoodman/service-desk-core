import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Subscription } from 'rxjs';
import { describeError } from '../../core/api-error';
import { Session } from '../../core/session';
import { Icon } from '../../ui/icon';
import { RequestDetail } from '../request-detail/request-detail';
import {
  CATEGORY_LABEL,
  REQUEST_STATUSES,
  STATUS_HINT,
  STATUS_LABEL,
  type RequestDetail as Detail,
  type RequestStatus,
  type RequestSummary,
} from '../request.model';
import { CATEGORY_VISUAL, STATUS_ICON } from '../request-visuals';
import { RequestsApi } from '../requests-api';
import { StatusBadge } from '../status-badge';

type ListState = 'loading' | 'ready' | 'error';
type DetailState = 'idle' | 'loading' | 'ready' | 'not-found' | 'error';

function isStatus(value: string | undefined): value is RequestStatus {
  return (REQUEST_STATUSES as readonly string[]).includes(value ?? '');
}

/**
 * Pantalla de seguimiento: la filial ve sus solicitudes con su estado actual, filtra por
 * estado, busca una por número y abre su detalle. Muestra con claridad los estados de
 * carga, lista vacía y error.
 */
@Component({
  selector: 'app-requests-page',
  imports: [CurrencyPipe, DatePipe, RouterLink, Icon, RequestDetail, StatusBadge],
  templateUrl: './requests-page.html',
})
export class RequestsPage {
  private readonly api = inject(RequestsApi);
  protected readonly session = inject(Session);

  protected readonly statuses = REQUEST_STATUSES;
  protected readonly statusLabel = STATUS_LABEL;
  protected readonly statusHint = STATUS_HINT;
  protected readonly statusIcon = STATUS_ICON;
  protected readonly categoryLabel = CATEGORY_LABEL;
  protected readonly categoryVisual = CATEGORY_VISUAL;

  /** Parámetro ?estado= de la URL (lo entrega el router). Un valor desconocido equivale a "todas". */
  readonly estado = input<string>();
  protected readonly statusFilter = computed<RequestStatus | ''>(() => {
    const value = this.estado();
    return isStatus(value) ? value : '';
  });

  // Listado
  protected readonly items = signal<readonly RequestSummary[]>([]);
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly listState = signal<ListState>('loading');
  protected readonly listError = signal('');
  protected readonly loadingMore = signal(false);

  // Detalle (al abrir una fila o al buscar por número)
  protected readonly detail = signal<Detail | null>(null);
  protected readonly detailState = signal<DetailState>('idle');
  protected readonly detailError = signal('');
  protected readonly searchTerm = signal('');

  private listRequest?: Subscription;
  private detailRequest?: Subscription;

  constructor() {
    // Otra filial: se cierra el detalle abierto, que ya no le pertenece.
    effect(() => {
      this.session.user();
      untracked(() => this.closeDetail());
    });
    // Otra filial u otro filtro: se recarga la lista. `untracked` evita que las señales
    // que lee reload() se vuelvan dependencias de este efecto.
    effect(() => {
      this.session.user();
      this.statusFilter();
      untracked(() => this.reload());
    });
  }

  protected reload(): void {
    this.listRequest?.unsubscribe(); // cancela una consulta anterior que siga en curso
    this.listState.set('loading');
    this.listRequest = this.api.list({ status: this.statusFilter() || undefined }).subscribe({
      next: (page) => {
        this.items.set(page.items);
        this.nextCursor.set(page.nextCursor);
        this.listState.set('ready');
      },
      error: (error: unknown) => {
        this.listError.set(describeError(error));
        this.listState.set('error');
      },
    });
  }

  protected loadMore(): void {
    const cursor = this.nextCursor();
    if (!cursor || this.loadingMore()) return;
    this.loadingMore.set(true);
    this.listRequest = this.api.list({ status: this.statusFilter() || undefined, cursor }).subscribe({
      next: (page) => {
        this.items.update((current) => [...current, ...page.items]);
        this.nextCursor.set(page.nextCursor);
        this.loadingMore.set(false);
      },
      error: (error: unknown) => {
        this.listError.set(describeError(error));
        this.listState.set('error');
        this.loadingMore.set(false);
      },
    });
  }

  protected search(event: Event): void {
    event.preventDefault();
    const id = this.searchTerm().trim().toUpperCase();
    if (id) this.openDetail(id);
  }

  protected openDetail(id: string): void {
    this.detailRequest?.unsubscribe();
    this.detailState.set('loading');
    this.detailRequest = this.api.get(id).subscribe({
      next: (request) => {
        this.detail.set(request);
        this.detailState.set('ready');
      },
      error: (error: unknown) => {
        const notFound = error instanceof HttpErrorResponse && error.status === 404;
        this.detailError.set(describeError(error));
        this.detailState.set(notFound ? 'not-found' : 'error');
      },
    });
  }

  protected closeDetail(): void {
    this.detailRequest?.unsubscribe();
    this.detail.set(null);
    this.detailState.set('idle');
  }
}
