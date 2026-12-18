import { describe, expect, it } from 'vitest';
import {
  authOk,
  createFakeApi,
  createFakeChannel,
  json,
  testPassword,
  user,
} from './fake-api.test-helper';
import { createSession } from './session';

const REFRESH = '/api/v1/auth/refresh';

const offline = () => Promise.reject(new TypeError('Failed to fetch'));
const unavailable = () => json(503, { statusCode: 503, message: 'Servicio no disponible' });

function setup() {
  const api = createFakeApi();
  const channel = createFakeChannel();
  let clock = 1_000_000;
  const waits: number[] = [];
  const advance = (ms: number) => (clock += ms);
  const session = createSession(api.client, {
    channel,
    now: () => clock,
    retryDelayMs: 0,
    wakeTimeoutMs: 90_000,
    // Las esperas no son reales: solo adelantan el reloj.
    sleep: async (ms) => {
      waits.push(ms);
      advance(ms);
    },
  });
  return { api, channel, session, advance, waits };
}

describe('sesión del navegador', () => {
  it('al cargar recupera la sesión con la cookie de refresh', async () => {
    const { api, session } = setup();
    api.on('POST', REFRESH, () => authOk('token-1'));

    expect(session.getSnapshot().status).toBe('loading');
    expect(await session.ready()).toEqual({ status: 'authenticated', user, waking: false });
    expect(await session.getAccessToken()).toBe('token-1');
  });

  it('sin cookie válida queda como visitante y no vuelve a intentarlo', async () => {
    const { api, session } = setup();
    api.on('POST', REFRESH, () => json(401, { statusCode: 401, message: 'Tu sesión expiró' }));

    expect((await session.ready()).status).toBe('anonymous');
    expect(await session.getAccessToken()).toBeNull();
    expect(api.count('POST', REFRESH)).toBe(1);
  });

  it('agrupa las renovaciones simultáneas en una sola petición', async () => {
    const { api, session } = setup();
    api.on('POST', REFRESH, () => authOk('token-1'));

    const tokens = await Promise.all([1, 2, 3, 4].map(() => session.getAccessToken()));

    expect(tokens).toEqual(['token-1', 'token-1', 'token-1', 'token-1']);
    expect(api.count('POST', REFRESH)).toBe(1);
  });

  it('renueva el access token un poco antes de que venza', async () => {
    const { api, session, advance } = setup();
    api.on(
      'POST',
      REFRESH,
      () => authOk('token-1', 900),
      () => authOk('token-2', 900),
    );
    await session.ready();

    advance(860_000); // quedan 40 s: todavía sirve
    expect(await session.getAccessToken()).toBe('token-1');
    advance(20_000); // quedan 20 s: se renueva antes de usarlo
    expect(await session.getAccessToken()).toBe('token-2');
  });

  it('si otra pestaña renovó primero (409), reintenta con la cookie nueva', async () => {
    const { api, session } = setup();
    api.on(
      'POST',
      REFRESH,
      () => json(409, { statusCode: 409, message: 'carrera' }),
      () => authOk('token-2'),
    );

    expect((await session.ready()).status).toBe('authenticated');
    expect(api.count('POST', REFRESH)).toBe(2);
  });

  it('si la API está despertando (503) al arrancar, sigue cargando y reintenta', async () => {
    const { api, session, waits } = setup();
    const seen: boolean[] = [];
    session.subscribe(() => seen.push(session.getSnapshot().waking));
    api.on('POST', REFRESH, unavailable, unavailable, offline, () => authOk('token-1'));

    const ready = session.ready();
    expect(session.getSnapshot().status).toBe('loading');

    expect(await ready).toEqual({ status: 'authenticated', user, waking: false });
    expect(api.count('POST', REFRESH)).toBe(4);
    expect(waits).toEqual([1_000, 2_000, 4_000]);
    expect(seen).toContain(true);
  });

  it('un 503 a mitad de sesión no la cierra', async () => {
    const { api, session, advance } = setup();
    api.on(
      'POST',
      REFRESH,
      () => authOk('token-1', 900),
      unavailable,
      () => json(502, {}),
      () => authOk('token-2', 900),
    );
    await session.ready();
    advance(900_000);

    expect(await session.getAccessToken()).toBe('token-2');
    expect(session.getSnapshot()).toEqual({ status: 'authenticated', user, waking: false });
  });

  it('un 401 cierra la sesión sin reintentar', async () => {
    const { api, session, waits } = setup();
    api.on(
      'POST',
      REFRESH,
      () => authOk('token-1'),
      () => json(401, { statusCode: 401, message: 'Tu sesión expiró' }),
    );
    await session.ready();

    expect(await session.refresh()).toBe(false);
    expect(session.getSnapshot().status).toBe('anonymous');
    expect(waits).toEqual([]);
  });

  it('pasado el plazo sin respuesta, entra como visitante solo si estaba arrancando', async () => {
    const starting = setup();
    starting.api.on('POST', REFRESH, offline);
    expect(await starting.session.ready()).toEqual({
      status: 'anonymous',
      user: null,
      waking: false,
    });
    expect(starting.waits.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(90_000);
    expect(starting.waits.length).toBeGreaterThan(10);

    const later = setup();
    later.api.on('POST', REFRESH, () => authOk('token-1'), unavailable);
    await later.session.ready();
    expect(await later.session.refresh()).toBe(false);
    expect(later.session.getSnapshot()).toEqual({ status: 'authenticated', user, waking: false });
  });

  it('login correcto: guarda la sesión y avisa a las demás pestañas', async () => {
    const { api, channel, session } = setup();
    api.on('POST', '/api/v1/auth/login', () => authOk('token-1'));

    const result = await session.login({ email: 'ana@example.com', password: testPassword() });

    expect(result).toEqual({ ok: true, user });
    expect(session.getSnapshot().status).toBe('authenticated');
    expect(channel.sent).toEqual(['login']);
  });

  it('login fallido: devuelve el mensaje y los errores por campo de la API', async () => {
    const { api, session } = setup();
    api.on('POST', '/api/v1/auth/register', () =>
      json(400, {
        statusCode: 400,
        message: 'Datos inválidos',
        issues: [{ path: 'password', message: 'Muy corta' }],
      }),
    );

    const result = await session.register({ email: 'a@b.co', name: 'A', password: testPassword() });

    expect(result).toEqual({
      ok: false,
      error: { message: 'Datos inválidos', fieldErrors: { password: 'Muy corta' } },
    });
  });

  it('demasiados intentos (429): devuelve el mensaje y cuántos segundos esperar', async () => {
    const { api, session } = setup();
    const body = {
      statusCode: 429,
      code: 'too_many_attempts',
      message: 'Demasiados intentos. Vuelve a intentarlo en 15 minutos.',
    };
    api.on(
      'POST',
      '/api/v1/auth/login',
      () =>
        new Response(JSON.stringify(body), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '873' },
        }),
      () => json(429, body),
    );

    const first = await session.login({ email: 'ana@example.com', password: testPassword() });
    expect(first).toEqual({
      ok: false,
      error: {
        message: body.message,
        fieldErrors: {},
        code: 'too_many_attempts',
        retryAfterSeconds: 873,
      },
    });
    expect(session.getSnapshot().status).not.toBe('authenticated');

    // Sin la cabecera se espera igual un rato, para no reenviar enseguida.
    const second = await session.login({ email: 'ana@example.com', password: testPassword() });
    expect(second.ok === false && second.error.retryAfterSeconds).toBe(60);
  });

  it('entrar con Google: envía el ID token y abre la sesión como el login', async () => {
    const { api, channel, session } = setup();
    api.on(
      'POST',
      '/api/v1/auth/google',
      () => authOk('token-1'),
      () =>
        json(401, {
          statusCode: 401,
          code: 'invalid_google_token',
          message: 'No se pudo comprobar tu cuenta de Google',
        }),
    );

    expect(await session.loginWithGoogle('id-token-de-google')).toEqual({ ok: true, user });
    expect(await api.calls[0]?.json()).toEqual({ idToken: 'id-token-de-google' });
    expect(session.getSnapshot().status).toBe('authenticated');
    expect(channel.sent).toEqual(['login']);

    expect(await session.loginWithGoogle('vencido')).toEqual({
      ok: false,
      error: {
        message: 'No se pudo comprobar tu cuenta de Google',
        fieldErrors: {},
        code: 'invalid_google_token',
      },
    });
  });

  it('logout cierra la sesión aquí y en las demás pestañas', async () => {
    const { api, channel, session } = setup();
    api.on('POST', REFRESH, () => authOk('token-1'));
    api.on('POST', '/api/v1/auth/logout', () => new Response(null, { status: 204 }));
    await session.ready();

    await session.logout();

    expect(session.getSnapshot().status).toBe('anonymous');
    expect(channel.sent).toEqual(['logout']);
  });

  it('reacciona a lo que pasa en otra pestaña', async () => {
    const { api, channel, session } = setup();
    api.on(
      'POST',
      REFRESH,
      () => json(401, {}),
      () => authOk('token-1'),
    );
    await session.ready();
    expect(session.getSnapshot().status).toBe('anonymous');

    channel.receive('login');
    await session.refresh();
    expect(session.getSnapshot().status).toBe('authenticated');

    channel.receive('logout');
    expect(session.getSnapshot().status).toBe('anonymous');
  });
});
