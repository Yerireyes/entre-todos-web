import createClient from 'openapi-fetch';
import { authMiddleware } from '../auth/auth-middleware';
import { createSession } from '../auth/session';
import type { paths } from './schema';

/**
 * Clientes HTTP tipados a partir del contrato OpenAPI de la API (`pnpm api:generate`).
 * Las rutas, parámetros y respuestas se comprueban en tiempo de compilación.
 *
 * En desarrollo, Vite reenvía /api a http://localhost:3000 (ver vite.config.ts), así la cookie
 * de sesión es del mismo origen.
 */
const baseUrl = import.meta.env.VITE_API_URL ?? '';

/** Solo para la sesión: sin middleware de auth, para no renovar dentro de una renovación. */
const authClient = createClient<paths>({ baseUrl, credentials: 'include' });

export const session = createSession(authClient, {
  channel:
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('entre-todos:auth'),
});

/** Cliente para todo lo demás: añade el access token y renueva la sesión si hace falta. */
export const api = createClient<paths>({ baseUrl, credentials: 'include' });
api.use(authMiddleware(session));

type JsonResponse<P extends keyof paths> = paths[P] extends {
  get: { responses: { 200: { content: { 'application/json': infer T } } } };
}
  ? T
  : never;

export type HealthResponse = JsonResponse<'/api/v1/health'>;
export type DefaultCatalog = JsonResponse<'/api/v1/catalog/default'>;
