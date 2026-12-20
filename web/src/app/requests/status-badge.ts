import { Component, computed, input } from '@angular/core';
import { STATUS_LABEL, type RequestStatus } from './request.model';
import { STATUS_TONE } from './request-visuals';

/** Píldora con el estado de una solicitud: color, punto y texto (el color nunca va solo). */
@Component({
  selector: 'app-status-badge',
  template: `
    <span
      class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap {{ tone().pill }}"
    >
      <span class="size-1.5 rounded-full {{ tone().dot }}"></span>
      {{ label() }}
    </span>
  `,
})
export class StatusBadge {
  readonly status = input.required<RequestStatus>();
  protected readonly tone = computed(() => STATUS_TONE[this.status()]);
  protected readonly label = computed(() => STATUS_LABEL[this.status()]);
}
