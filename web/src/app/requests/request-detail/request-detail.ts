import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, type ElementRef, afterNextRender, computed, input, output, viewChild } from '@angular/core';
import { Icon } from '../../ui/icon';
import { ACTION_LABEL, CATEGORY_LABEL, STATUS_HINT, type RequestDetail as Detail } from '../request.model';
import { CATEGORY_VISUAL, STATUS_TONE } from '../request-visuals';
import { StatusBadge } from '../status-badge';

/**
 * Detalle de una solicitud en un panel lateral: estado actual, qué significa y el historial.
 * Usa <dialog> nativo con showModal(): el navegador se encarga del foco, de la tecla Escape
 * y de devolver el foco a donde estaba al cerrar.
 */
@Component({
  selector: 'app-request-detail',
  imports: [CurrencyPipe, DatePipe, Icon, StatusBadge],
  templateUrl: './request-detail.html',
})
export class RequestDetail {
  readonly request = input.required<Detail>();
  readonly closed = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly categoryLabel = CATEGORY_LABEL;
  protected readonly actionLabel = ACTION_LABEL;
  protected readonly hint = computed(() => STATUS_HINT[this.request().status]);
  protected readonly tone = computed(() => STATUS_TONE[this.request().status]);
  protected readonly category = computed(() => CATEGORY_VISUAL[this.request().category]);

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }
}
