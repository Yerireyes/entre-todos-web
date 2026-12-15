import type { Client } from 'openapi-fetch';
import type { paths } from '../api/schema';

type JsonBody<T> = T extends { content: { 'application/json': infer B } } ? B : never;
type LoginOperation = paths['/api/v1/auth/login']['post'];

export type AuthResponse = JsonBody<LoginOperation['responses'][200]>;
export type AuthUser = AuthResponse['user'];
export type LoginInput = JsonBody<LoginOperation['requestBody']>;
export type RegisterInput = JsonBody<paths['/api/v1/auth/register']['post']['requestBody']>;

export type SessionStatus = 'loading' | 'authenticated' | 'anonymous';

export interface SessionSnapshot {
  status: SessionStatus;
  user: AuthUser | null;
}

/** Error de un formulario de auth, listo para mostrar: mensaje general y errores por campo. */
export interface AuthFailure {
  message: string;
  fieldErrors: Partial<Record<string, string>>;
}

export type AuthResult = { ok: true; user: AuthUser } | { ok: false; error: AuthFailure };

/** Lo mínimo de BroadcastChannel que se usa (permite probarlo sin navegador). */
export interface AuthChannel {
  postMessage(message: AuthEvent): void;
  addEventListener(type: 'message', listener: (event: { data: AuthEvent }) => void): void;
}
export type AuthEvent = 'login' | 'logout';

export interface SessionOptions {
  /** Avisa a las demás pestañas de un login o logout. */
  channel?: AuthChannel | null;
  now?: () => number;
  /** Espera antes de reintentar cuando otra pestaña renovó primero (409). */
  retryDelayMs?: number;
}

/** Margen para renovar antes de que el access token venza en medio de una petición. */
const EXPIRY_MARGIN_MS = 30_000;
const REFRESH_ATTEMPTS = 3;

export type Session = ReturnType<typeof createSession>;

/**
 * Sesión del usuario en el navegador.
 *
 * - El access token vive solo en memoria: un XSS no lo encuentra en localStorage y al cerrar la
 *   pestaña desaparece. Al recargar se recupera con el refresh token, que está en una cookie
 *   httpOnly que JavaScript no puede leer.
 * - Las renovaciones se agrupan: si diez peticiones necesitan token a la vez, sale una sola.
 * - Un 409 al renovar significa que otra pestaña rotó la cookie primero; se reintenta con la nueva.
 *
 * `client` debe ser un cliente SIN el middleware de auth, para no renovar dentro de una renovación.
 */
export function createSession(client: Client<paths>, options: SessionOptions = {}) {
  const now = options.now ?? Date.now;
  const retryDelayMs = options.retryDelayMs ?? 250;
  const listeners = new Set<() => void>();

  let snapshot: SessionSnapshot = { status: 'loading', user: null };
  let accessToken: string | null = null;
  let expiresAt = 0;
  let refreshing: Promise<boolean> | null = null;

  function set(next: SessionSnapshot) {
    snapshot = next;
    for (const listener of listeners) listener();
  }

  function apply(response: AuthResponse) {
    accessToken = response.accessToken;
    expiresAt = now() + response.expiresIn * 1000;
    set({ status: 'authenticated', user: response.user });
  }

  function clear() {
    accessToken = null;
    expiresAt = 0;
    if (snapshot.status !== 'anonymous') set({ status: 'anonymous', user: null });
  }

  async function doRefresh(): Promise<boolean> {
    try {
      for (let attempt = 1; attempt <= REFRESH_ATTEMPTS; attempt++) {
        const { data, response } = await client.POST('/api/v1/auth/refresh');
        if (data) {
          apply(data);
          return true;
        }
        if (response.status !== 409 || attempt === REFRESH_ATTEMPTS) break;
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
      clear();
      return false;
    } catch {
      // Sin red no se sabe si la sesión sigue viva: no se cierra, salvo al arrancar.
      if (snapshot.status === 'loading') clear();
      return false;
    }
  }

  const session = {
    getSnapshot: (): SessionSnapshot => snapshot,

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Renueva la sesión. Varias llamadas simultáneas comparten la misma petición. */
    refresh(): Promise<boolean> {
      refreshing ??= doRefresh().finally(() => {
        refreshing = null;
      });
      return refreshing;
    },

    /** Resuelve cuando se sabe si hay sesión (al cargar la app intenta recuperarla). */
    async ready(): Promise<SessionSnapshot> {
      if (snapshot.status === 'loading') await session.refresh();
      return snapshot;
    },

    /** Access token vigente, renovándolo si está por vencer. `null` si no hay sesión. */
    async getAccessToken(): Promise<string | null> {
      if (accessToken && expiresAt - now() > EXPIRY_MARGIN_MS) return accessToken;
      if (snapshot.status === 'anonymous') return null;
      await session.refresh();
      return accessToken;
    },

    async login(body: LoginInput): Promise<AuthResult> {
      const { data, error, response } = await client.POST('/api/v1/auth/login', { body });
      return finish(data, error, response);
    },

    async register(body: RegisterInput): Promise<AuthResult> {
      const { data, error, response } = await client.POST('/api/v1/auth/register', { body });
      return finish(data, error, response);
    },

    async logout(): Promise<void> {
      try {
        await client.POST('/api/v1/auth/logout');
      } finally {
        clear();
        options.channel?.postMessage('logout');
      }
    },
  };

  function finish(data: AuthResponse | undefined, error: unknown, response: Response): AuthResult {
    if (data) {
      apply(data);
      options.channel?.postMessage('login');
      return { ok: true, user: data.user };
    }
    return { ok: false, error: toFailure(error, response.status) };
  }

  options.channel?.addEventListener('message', ({ data }) => {
    if (data === 'logout') clear();
    // La cookie es común a todas las pestañas: basta con renovar para entrar también aquí.
    if (data === 'login') void session.refresh();
  });

  return session;
}

/** Convierte el cuerpo `ApiError` de la API en mensajes para el formulario. */
export function toFailure(error: unknown, status: number): AuthFailure {
  const body = (error ?? {}) as {
    message?: unknown;
    issues?: Array<{ path: string; message: string }>;
  };
  const fieldErrors: AuthFailure['fieldErrors'] = {};
  for (const issue of body.issues ?? []) fieldErrors[issue.path] ??= issue.message;

  const message =
    typeof body.message === 'string'
      ? body.message
      : status >= 500
        ? 'El servidor no responde. Inténtalo en un momento.'
        : 'No se pudo completar. Inténtalo de nuevo.';
  return { message, fieldErrors };
}
