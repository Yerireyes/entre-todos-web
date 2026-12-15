import type { Middleware } from 'openapi-fetch';
import type { Session } from './session';

/**
 * Middleware de openapi-fetch que:
 * 1. Añade `Authorization: Bearer <access token>` (renovándolo antes si está por vencer).
 * 2. Si la API responde 401 igualmente (token revocado, reloj desfasado…), renueva la sesión
 *    una vez y repite la petición. Si no se puede renovar, devuelve el 401 original.
 */
export function authMiddleware(session: Session): Middleware {
  // Copia de cada petición para poder repetirla: el cuerpo de un Request solo se lee una vez.
  const retriable = new Map<string, Request>();

  return {
    async onRequest({ request, id }) {
      const token = await session.getAccessToken();
      if (!token) return undefined;
      request.headers.set('Authorization', `Bearer ${token}`);
      retriable.set(id, request.clone());
      return request;
    },

    async onResponse({ response, id, options }) {
      const original = retriable.get(id);
      retriable.delete(id);
      if (response.status !== 401 || !original) return undefined;

      if (!(await session.refresh())) return undefined;
      const token = await session.getAccessToken();
      if (!token) return undefined;
      original.headers.set('Authorization', `Bearer ${token}`);
      return options.fetch(original);
    },

    onError({ id }) {
      retriable.delete(id);
    },
  };
}
