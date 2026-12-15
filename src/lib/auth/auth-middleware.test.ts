import { describe, expect, it } from 'vitest';
import { authMiddleware } from './auth-middleware';
import { authOk, createFakeApi, json, testPassword } from './fake-api.test-helper';
import { createSession } from './session';

const REFRESH = '/api/v1/auth/refresh';
const ME = '/api/v1/auth/me';

function setup() {
  // La sesión usa su propio cliente; las peticiones de la app pasan por otro con el middleware.
  const auth = createFakeApi();
  const app = createFakeApi();
  const session = createSession(auth.client, { retryDelayMs: 0 });
  app.client.use(authMiddleware(session));
  return { auth, app, session };
}

const meResponse = {
  id: '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4d',
  email: 'a@b.co',
  name: 'Ana',
  emailVerified: false,
};

describe('middleware de auth', () => {
  it('añade el access token a las peticiones', async () => {
    const { auth, app } = setup();
    auth.on('POST', REFRESH, () => authOk('token-1'));
    app.on('GET', ME, () => json(200, meResponse));

    const { data } = await app.client.GET(ME);

    expect(data).toEqual(meResponse);
    expect(app.calls[0]!.headers.get('Authorization')).toBe('Bearer token-1');
  });

  it('si la API responde 401, renueva la sesión y repite la petición una vez', async () => {
    const { auth, app } = setup();
    auth.on(
      'POST',
      REFRESH,
      () => authOk('token-viejo'),
      () => authOk('token-nuevo'),
    );
    app.on(
      'GET',
      ME,
      () => json(401, { statusCode: 401, message: 'revocado' }),
      () => json(200, meResponse),
    );

    const { data, response } = await app.client.GET(ME);

    expect(response.status).toBe(200);
    expect(data).toEqual(meResponse);
    expect(app.calls.map((c) => c.headers.get('Authorization'))).toEqual([
      'Bearer token-viejo',
      'Bearer token-nuevo',
    ]);
  });

  it('conserva el cuerpo al repetir una petición POST', async () => {
    const { auth, app } = setup();
    auth.on(
      'POST',
      REFRESH,
      () => authOk('t1'),
      () => authOk('t2'),
    );
    app.on(
      'POST',
      '/api/v1/auth/login',
      () => json(401, {}),
      async (request) => json(200, { echo: await request.json() }),
    );

    const password = testPassword();
    const { data } = await app.client.POST('/api/v1/auth/login', {
      body: { email: 'a@b.co', password },
    });

    expect(data).toEqual({ echo: { email: 'a@b.co', password } });
  });

  it('si no se puede renovar, devuelve el 401 y la sesión queda cerrada', async () => {
    const { auth, app, session } = setup();
    auth.on(
      'POST',
      REFRESH,
      () => authOk('t1'),
      () => json(401, {}),
    );
    app.on('GET', ME, () => json(401, { statusCode: 401, message: 'revocado' }));

    const { response } = await app.client.GET(ME);

    expect(response.status).toBe(401);
    expect(app.count('GET', ME)).toBe(1);
    expect(session.getSnapshot().status).toBe('anonymous');
  });

  it('sin sesión no envía token ni intenta renovar en cada petición', async () => {
    const { auth, app } = setup();
    auth.on('POST', REFRESH, () => json(401, {}));
    app.on('GET', '/api/v1/catalog/default', () => json(200, { categories: [], penalties: [] }));

    await app.client.GET('/api/v1/catalog/default');
    await app.client.GET('/api/v1/catalog/default');

    expect(app.calls.every((c) => !c.headers.has('Authorization'))).toBe(true);
    expect(auth.count('POST', REFRESH)).toBe(1);
  });
});
