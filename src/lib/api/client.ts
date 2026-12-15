import createClient from 'openapi-fetch';
import type { paths } from './schema';

/**
 * Cliente HTTP tipado a partir del contrato OpenAPI de la API (`pnpm api:generate`).
 * Las rutas, parámetros y respuestas se comprueban en tiempo de compilación.
 *
 * En desarrollo, Vite reenvía /api a http://localhost:3000 (ver vite.config.ts).
 */
export const api = createClient<paths>({
  baseUrl: import.meta.env.VITE_API_URL ?? '',
  credentials: 'include',
});

type JsonResponse<P extends keyof paths> = paths[P] extends {
  get: { responses: { 200: { content: { 'application/json': infer T } } } };
}
  ? T
  : never;

export type HealthResponse = JsonResponse<'/api/v1/health'>;
export type DefaultCatalog = JsonResponse<'/api/v1/catalog/default'>;
