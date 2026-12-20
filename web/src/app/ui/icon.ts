import { Component, input } from '@angular/core';

export type IconName =
  | 'inbox'
  | 'list'
  | 'clock'
  | 'bolt'
  | 'check'
  | 'lock'
  | 'search'
  | 'close'
  | 'cart'
  | 'users'
  | 'calculator'
  | 'user';

/**
 * Íconos de trazo propios (SVG en línea): sin librerías de terceros ni peticiones extra.
 * El tamaño y el color los pone quien lo usa, con clases: `<app-icon name="lock" class="size-5" />`.
 */
@Component({
  selector: 'app-icon',
  host: { class: 'inline-block shrink-0', 'aria-hidden': 'true' },
  template: `
    <svg
      class="size-full"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      @switch (name()) {
        @case ('inbox') {
          <path d="M4 13l2.5-7h11L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
          <path d="M4 13h4.5a3.5 3.5 0 0 0 7 0H20" />
        }
        @case ('list') {
          <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
        }
        @case ('clock') {
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4l2.5 2.5" />
        }
        @case ('bolt') {
          <path d="M13 3 5 14h6l-1 7 8-11h-6z" />
        }
        @case ('check') {
          <circle cx="12" cy="12" r="8" />
          <path d="m8.5 12.5 2.5 2.5 4.5-5" />
        }
        @case ('lock') {
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        }
        @case ('search') {
          <circle cx="11" cy="11" r="6" />
          <path d="m20 20-4.5-4.5" />
        }
        @case ('close') {
          <path d="M6 6l12 12M18 6 6 18" />
        }
        @case ('cart') {
          <path d="M3 4h2l2.4 10.2a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L20 8H6.2" />
          <circle cx="9" cy="19" r="1.5" />
          <circle cx="17" cy="19" r="1.5" />
        }
        @case ('users') {
          <circle cx="9" cy="8" r="3" />
          <path d="M3 19a6 6 0 0 1 12 0" />
          <circle cx="17" cy="9" r="2.5" />
          <path d="M16 14a5 5 0 0 1 5 5" />
        }
        @case ('calculator') {
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01" />
        }
        @case ('user') {
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20a8 8 0 0 1 16 0" />
        }
      }
    </svg>
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
}
