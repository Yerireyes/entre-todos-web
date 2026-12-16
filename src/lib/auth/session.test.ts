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

function setup() {
  const api = createFakeApi();
  const channel = createFakeChannel();
  let clock = 1_000_000;
  const session = createSession(api.client, { channel, now: () => clock, retryDelayMs: 0 });
  return { api, channel, session, advance: (ms: number) => (clock += ms) };
}

describe('sesión del navegador', () => {
  it('al cargar recupera la sesión con la cookie de refresh', async () => {
    const { api, session } = setup();
    api.on('POST', REFRESH, () => authOk('token-1'));

    expect(session.getSnapshot().status).toBe('loading');
    expect(await session.ready()).toEqual({ status: 'authenticated', user });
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

  it('sin red al arrancar entra como visitante; sin red después, no cierra la sesión', async () => {
    const offline = setup();
    offline.api.on('POST', REFRESH, () => Promise.reject(new TypeError('Failed to fetch')));
    expect((await offline.session.ready()).status).toBe('anonymous');

    const later = setup();
    later.api.on(
      'POST',
      REFRESH,
      () => authOk('token-1'),
      () => Promise.reject(new TypeError('Failed to fetch')),
    );
    await later.session.ready();
    expect(await later.session.refresh()).toBe(false);
    expect(later.session.getSnapshot().status).toBe('authenticated');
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
