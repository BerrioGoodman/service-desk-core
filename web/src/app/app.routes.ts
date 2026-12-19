import type { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    title: 'Mis solicitudes · Mesa de Solicitudes',
    loadComponent: () => import('./requests/requests-page/requests-page').then((m) => m.RequestsPage),
  },
  { path: '**', redirectTo: '' },
];
