import type { Client } from 'openapi-fetch';
import { parseRetryAfter, toFormFailure, type FormFailure } from '../api/errors';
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
  /** La API no responde (dormida o sin red) y se está reintentando la renovación. */
  waking: boolean;
}

/** Error de un formulario de auth, listo para mostrar: mensaje general y errores por campo. */
export type AuthFailure = FormFailure;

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
  /** Cuánto se sigue reintentando mientras la API no responde (502/503/504 o sin red). */
  wakeTimeoutMs?: number;
  /** Espera entre reintentos (inyectable para los tests). */
  sleep?: (ms: number) => Promise<void>;
}

/** Margen para renovar antes de que el access token venza en medio de una petición. */
const EXPIRY_MARGIN_MS = 30_000;
const REFRESH_ATTEMPTS = 3;
/** Espera si un 429 llega sin `Retry-After` legible: para no reenviar enseguida. */
const DEFAULT_RETRY_AFTER_SECONDS = 60;
/** La API dormida tarda unos 30 s en despertar; se le da margen de sobra. */
const WAKE_TIMEOUT_MS = 90_000;
const WAKE_FIRST_DELAY_MS = 1_000;
const WAKE_MAX_DELAY_MS = 5_000;
/** Respuestas del proxy o de la API mientras despierta: no dicen nada de la sesión. */
const UNAVAILABLE = new Set([502, 503, 504]);

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type RefreshOutcome =
  { kind: 'ok'; data: AuthResponse } | { kind: 'retry' | 'unavailable' | 'rejected' };

export type Session = ReturnType<typeof createSession>;

/**
 * Sesión del usuario en el navegador.
 *
 * - El access token vive solo en memoria: un XSS no lo encuentra en localStorage y al cerrar la
 *   pestaña desaparece. Al recargar se recupera con el refresh token, que está en una cookie
 *   httpOnly que JavaScript no puede leer.
 * - Las renovaciones se agrupan: si diez peticiones necesitan token a la vez, sale una sola.
 * - Un 409 al renovar significa que otra pestaña rotó la cookie primero; se reintenta con la nueva.
 * - Si la API no responde (502/503/504 o sin red), no se sabe si la sesión sigue viva: se reintenta
 *   con esperas crecientes hasta `wakeTimeoutMs` sin cerrarla. Pasado el plazo solo se entra como
 *   visitante si la app estaba arrancando.
 *
 * `client` debe ser un cliente SIN el middleware de auth, para no renovar dentro de una renovación.
 */
export function createSession(client: Client<paths>, options: SessionOptions = {}) {
  const now = options.now ?? Date.now;
  const retryDelayMs = options.retryDelayMs ?? 250;
  const wakeTimeoutMs = options.wakeTimeoutMs ?? WAKE_TIMEOUT_MS;
  const sleep = options.sleep ?? defaultSleep;
  const listeners = new Set<() => void>();

  let snapshot: SessionSnapshot = { status: 'loading', user: null, waking: false };
  let accessToken: string | null = null;
  let expiresAt = 0;
  let refreshing: Promise<boolean> | null = null;

  function set(next: SessionSnapshot) {
    snapshot = next;
    for (const listener of listeners) listener();
  }

  function setWaking(waking: boolean) {
    if (snapshot.waking !== waking) set({ ...snapshot, waking });
  }

  function apply(response: AuthResponse) {
    accessToken = response.accessToken;
    expiresAt = now() + response.expiresIn * 1000;
    set({ status: 'authenticated', user: response.user, waking: false });
  }

  function clear() {
    accessToken = null;
    expiresAt = 0;
    if (snapshot.status !== 'anonymous' || snapshot.waking) {
      set({ status: 'anonymous', user: null, waking: false });
    }
  }

  async function attemptRefresh(): Promise<RefreshOutcome> {
    try {
      const { data, response } = await client.POST('/api/v1/auth/refresh');
      if (data) return { kind: 'ok', data };
      if (response.status === 409) return { kind: 'retry' };
      return { kind: UNAVAILABLE.has(response.status) ? 'unavailable' : 'rejected' };
    } catch {
      return { kind: 'unavailable' };
    }
  }

  async function doRefresh(): Promise<boolean> {
    const deadline = now() + wakeTimeoutMs;
    let conflicts = 0;
    let wakeDelay = WAKE_FIRST_DELAY_MS;
    for (;;) {
      const outcome = await attemptRefresh();
      if (outcome.kind === 'ok') {
        apply(outcome.data);
        return true;
      }
      if (
        outcome.kind === 'rejected' ||
        (outcome.kind === 'retry' && ++conflicts >= REFRESH_ATTEMPTS)
      ) {
        clear();
        return false;
      }
      if (outcome.kind === 'retry') {
        await sleep(retryDelayMs);
        continue;
      }
      // La API no responde: se reintenta hasta el plazo sin cerrar la sesión.
      if (now() + wakeDelay > deadline) {
        if (snapshot.status === 'loading') clear();
        else setWaking(false);
        return false;
      }
      setWaking(true);
      await sleep(wakeDelay);
      wakeDelay = Math.min(wakeDelay * 2, WAKE_MAX_DELAY_MS);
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

    /** Entra (o crea la cuenta) con el ID token de Google Identity Services. */
    async loginWithGoogle(idToken: string): Promise<AuthResult> {
      const { data, error, response } = await client.POST('/api/v1/auth/google', {
        body: { idToken },
      });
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
    const failure = toFormFailure(error, response.status);
    // Demasiados intentos (login o registro): la API dice cuánto esperar.
    if (response.status === 429) {
      failure.retryAfterSeconds =
        parseRetryAfter(response.headers.get('Retry-After'), now()) ?? DEFAULT_RETRY_AFTER_SECONDS;
    }
    return { ok: false, error: failure };
  }

  options.channel?.addEventListener('message', ({ data }) => {
    if (data === 'logout') clear();
    // La cookie es común a todas las pestañas: basta con renovar para entrar también aquí.
    if (data === 'login') void session.refresh();
  });

  return session;
}
