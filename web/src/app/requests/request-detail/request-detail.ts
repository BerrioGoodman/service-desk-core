import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, input, output } from '@angular/core';
import {
  ACTION_LABEL,
  CATEGORY_LABEL,
  STATUS_HINT,
  STATUS_LABEL,
  type RequestDetail as Detail,
} from '../request.model';

/** Detalle de una solicitud: estado actual, qué significa y el historial de cambios. */
@Component({
  selector: 'app-request-detail',
  imports: [CurrencyPipe, DatePipe],
  templateUrl: './request-detail.html',
  styleUrl: './request-detail.scss',
})
export class RequestDetail {
  readonly request = input.required<Detail>();
  readonly closed = output<void>();

  protected readonly statusLabel = STATUS_LABEL;
  protected readonly statusHint = STATUS_HINT;
  protected readonly categoryLabel = CATEGORY_LABEL;
  protected readonly actionLabel = ACTION_LABEL;
}
