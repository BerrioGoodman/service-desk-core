import type { NextFunction, Request, Response } from 'express';
import type { Actor } from '../../../domain/request.js';
import { SIMULATED_USERS } from './simulated-users.js';

/**
 * Middleware de autenticación: lee `Authorization: Bearer <token>`, resuelve el usuario y lo deja
 * en `res.locals.actor`. Sin token válido responde 401 y la petición no sigue.
 */
export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const [scheme, token] = (req.header('authorization') ?? '').split(' ');
  const user = scheme === 'Bearer' && token !== undefined ? SIMULATED_USERS[token] : undefined;

  if (user === undefined) {
    res.status(401).json({ error: 'UNAUTHENTICATED', message: 'Falta un token de usuario válido.' });
    return;
  }

  const actor: Actor = { userId: user.userId, tenantId: user.tenantId, role: user.role };
  res.locals.actor = actor;
  next();
}

/** Lee el actor que dejó `authenticate`. Solo se usa en rutas que pasan por ese middleware. */
export function actorOf(res: Response): Actor {
  return res.locals.actor as Actor;
}
