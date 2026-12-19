import type { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Session } from './session';

/** Agrega `Authorization: Bearer <token>` del usuario activo a toda petición hacia nuestra API. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);

  const { token } = inject(Session).user();
  return next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }));
};
