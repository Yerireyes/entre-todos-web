import createClient from 'openapi-fetch';
import type { paths } from '../api/schema';
import type { AuthEvent } from './session';

type Handler = (request: Request) => Response | Promise<Response>;

export const user = {
  id: '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4d',
  email: 'ana@example.com',
  name: 'Ana',
  emailVerified: false,
};

export const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export const authOk = (accessToken: string, expiresIn = 900) =>
  json(200, { accessToken, tokenType: 'Bearer', expiresIn, user });

/**
 * API falsa: cada ruta responde con la cola de respuestas que se le asigne y guarda las
 * peticiones recibidas para poder comprobarlas.
 */
export function createFakeApi() {
  const routes = new Map<string, Handler[]>();
  const calls: Request[] = [];

  const fetch = async (request: Request) => {
    calls.push(request.clone());
    const key = `${request.method} ${new URL(request.url).pathname}`;
    const queue = routes.get(key);
    const handler = queue && queue.length > 1 ? queue.shift() : queue?.[0];
    if (!handler) throw new Error(`Ruta no simulada: ${key}`);
    return handler(request);
  };

  return {
    client: createClient<paths>({ baseUrl: 'http://api.test', fetch }),
    calls,
    /** Encola respuestas; la última se repite indefinidamente. */
    on(method: string, path: string, ...handlers: Handler[]) {
      routes.set(`${method} ${path}`, handlers);
    },
    count(method: string, path: string) {
      return calls.filter((c) => c.method === method && new URL(c.url).pathname === path).length;
    },
  };
}

/** Canal entre pestañas en memoria. */
export function createFakeChannel() {
  const listeners: Array<(event: { data: AuthEvent }) => void> = [];
  const sent: AuthEvent[] = [];
  return {
    sent,
    postMessage: (message: AuthEvent) => void sent.push(message),
    addEventListener: (_: 'message', listener: (event: { data: AuthEvent }) => void) =>
      void listeners.push(listener),
    /** Simula un mensaje llegado desde otra pestaña. */
    receive: (data: AuthEvent) => listeners.forEach((listener) => listener({ data })),
  };
}

/** Contraseña generada en cada ejecución: no hay credenciales escritas en el código. */
export const testPassword = () => crypto.randomUUID();
