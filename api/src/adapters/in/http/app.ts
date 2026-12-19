/**
 * Adaptador de entrada HTTP (Express 5). Solo traduce: HTTP → caso de uso → HTTP.
 * No contiene reglas de negocio ni sabe qué base de datos hay detrás.
 *
 * Express 5 envía al manejador de errores cualquier promesa rechazada en una ruta async,
 * por eso las rutas no necesitan try/catch.
 */
import express, { type Express } from 'express';
import { NotFoundError } from '../../../application/errors.js';
import type { UseCases } from '../../../application/use-cases.js';
import { actorOf, authenticate } from './authenticate.js';
import { errorHandler } from './error-handler.js';
import { toDetail, toSummary } from './presenters.js';
import { actionSchema, createRequestSchema, isValidRequestId, listQuerySchema } from './schemas.js';

export function createApp(useCases: UseCases): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  // Sin autenticación: lo usan Docker y el balanceador para saber si la API está viva.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const requests = express.Router();
  requests.use(authenticate);

  requests.get('/', async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const page = await useCases.listRequests(actorOf(res), query);
    res.json({ items: page.items.map(toSummary), nextCursor: page.nextCursor ?? null });
  });

  requests.get('/:id', async (req, res) => {
    const id = requireValidId(req.params.id);
    res.json(toDetail(await useCases.getRequest(actorOf(res), id)));
  });

  requests.post('/', async (req, res) => {
    const input = createRequestSchema.parse(req.body);
    const created = await useCases.registerRequest(actorOf(res), input);
    res.status(201).location(`/api/requests/${created.id}`).json(toDetail(created));
  });

  requests.post('/:id/actions', async (req, res) => {
    const id = requireValidId(req.params.id);
    const { action } = actionSchema.parse(req.body);
    res.json(toDetail(await useCases.performAction(actorOf(res), id, action)));
  });

  app.use('/api/requests', requests);

  app.use((_req, res) => {
    res.status(404).json({ error: 'NOT_FOUND', message: 'La ruta no existe.' });
  });
  app.use(errorHandler);

  return app;
}

/** Un id mal formado no puede existir: se responde exactamente igual que a uno inexistente. */
function requireValidId(id: string): string {
  if (!isValidRequestId(id)) throw new NotFoundError();
  return id;
}
