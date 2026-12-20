import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Session } from './core/session';
import type { RequestStatus } from './requests/request.model';
import { STATUS_ICON } from './requests/request-visuals';
import { Icon, type IconName } from './ui/icon';

interface NavItem {
  readonly label: string;
  readonly icon: IconName;
  readonly status: RequestStatus | null;
}

/** Marco de la aplicación: menú lateral con los filtros por estado y el usuario de prueba. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon],
  templateUrl: './app.html',
})
export class App {
  protected readonly session = inject(Session);

  // El filtro vive en la URL (?estado=…): se puede recargar, compartir y volver atrás.
  protected readonly nav: readonly NavItem[] = [
    { label: 'Todas', icon: 'list', status: null },
    { label: 'Registradas', icon: STATUS_ICON.REGISTRADA, status: 'REGISTRADA' },
    { label: 'En atención', icon: STATUS_ICON.EN_ATENCION, status: 'EN_ATENCION' },
    { label: 'Resueltas', icon: STATUS_ICON.RESUELTA, status: 'RESUELTA' },
    { label: 'Cerradas', icon: STATUS_ICON.CERRADA, status: 'CERRADA' },
  ];

  /** Activo solo si la ruta y los parámetros coinciden exactamente ("Todas" = sin filtro). */
  protected readonly exactMatch = {
    paths: 'exact',
    queryParams: 'exact',
    fragment: 'ignored',
    matrixParams: 'ignored',
  } as const;
}
