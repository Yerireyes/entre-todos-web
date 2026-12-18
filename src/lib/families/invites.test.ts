import { describe, expect, it } from 'vitest';
import { createFakeApi, json } from '../auth/fake-api.test-helper';
import type { Family } from './families';
import {
  acceptInvite,
  canInvite,
  clearInviteToken,
  createInvite,
  formatInviteExpiry,
  inviteLink,
  previewInvite,
  readInviteToken,
  resolveInviteToken,
} from './invites';

const FAMILY_ID = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4e';
const MEMBER_ID = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c50';
/** Token generado en cada ejecución, como los de la API: nada sensible escrito en el código. */
const newToken = () => crypto.randomUUID().replaceAll('-', '');

const family: Family = {
  id: FAMILY_ID,
  name: 'Casa Reyes',
  timezone: 'America/Lima',
  weekStartsOn: 1,
  periodType: 'weekly',
  targetPoints: null,
  settings: { childLogsRequireApproval: true, adultsCanManageCatalog: false },
  pendingChange: null,
  createdAt: '2026-12-15T19:40:00.000Z',
  members: [
    {
      id: MEMBER_ID,
      displayName: 'Mateo',
      role: 'child',
      capacityPercent: 40,
      targetPoints: null,
      color: null,
      avatarUrl: null,
      hasAccount: true,
      isMe: true,
      active: true,
    },
  ],
};

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

const brokenStorage = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('SecurityError');
  },
  removeItem: () => {
    throw new Error('SecurityError');
  },
};

describe('crear una invitación', () => {
  it('solo se ofrece para un miembro activo sin cuenta', () => {
    expect(canInvite({ active: true, hasAccount: false })).toBe(true);
    expect(canInvite({ active: true, hasAccount: true })).toBe(false);
    expect(canInvite({ active: false, hasAccount: false })).toBe(false);
  });

  it('devuelve el token y la caducidad', async () => {
    const api = createFakeApi();
    const invite = { memberId: MEMBER_ID, token: newToken(), expiresAt: '2026-12-22T19:40:00Z' };
    api.on('POST', `/api/v1/families/${FAMILY_ID}/members/${MEMBER_ID}/invites`, () =>
      json(201, invite),
    );

    expect(await createInvite(api.client, FAMILY_ID, MEMBER_ID)).toEqual({ ok: true, invite });
  });

  it('si el miembro ya tiene cuenta, el error trae su código', async () => {
    const api = createFakeApi();
    api.on('POST', `/api/v1/families/${FAMILY_ID}/members/${MEMBER_ID}/invites`, () =>
      json(409, { statusCode: 409, message: 'Ya tiene cuenta', code: 'member_has_account' }),
    );

    expect(await createInvite(api.client, FAMILY_ID, MEMBER_ID)).toEqual({
      ok: false,
      error: { message: 'Ya tiene cuenta', fieldErrors: {}, code: 'member_has_account' },
    });
  });

  it('el enlace lleva el token en el fragmento', () => {
    expect(inviteLink('https://entre-todos.app', 'abc_123-XYZ')).toBe(
      'https://entre-todos.app/invitacion#abc_123-XYZ',
    );
  });
});

describe('ver y aceptar una invitación', () => {
  it('muestra la familia y el perfil a los que invita', async () => {
    const api = createFakeApi();
    const token = newToken();
    const preview = {
      familyName: 'Casa Reyes',
      memberDisplayName: 'Mateo',
      expiresAt: '2026-12-22T19:40:00Z',
    };
    api.on('POST', '/api/v1/invites/preview', () => json(200, preview));

    expect(await previewInvite(api.client, token)).toEqual({ ok: true, preview });
    expect(await api.calls[0]!.json()).toEqual({ token });
  });

  it('una invitación caducada da el mensaje de la API con su código', async () => {
    const api = createFakeApi();
    api.on('POST', '/api/v1/invites/preview', () =>
      json(410, { statusCode: 410, message: 'La invitación caducó', code: 'invite_expired' }),
    );

    expect(await previewInvite(api.client, newToken())).toEqual({
      ok: false,
      error: { message: 'La invitación caducó', fieldErrors: {}, code: 'invite_expired' },
    });
  });

  it('un token con formato inválido es un enlace mal copiado', async () => {
    const api = createFakeApi();
    api.on('POST', '/api/v1/invites/preview', () =>
      json(400, {
        statusCode: 400,
        message: 'Revisa los datos',
        issues: [{ path: 'token', message: 'Muy corto' }],
      }),
    );

    const result = await previewInvite(api.client, 'corto');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.message).toMatch(/enlace de invitación no es válido/);
    expect(result.error.fieldErrors).toEqual({});
  });

  it('al aceptar devuelve la familia con el perfil ya enlazado', async () => {
    const api = createFakeApi();
    const token = newToken();
    api.on('POST', '/api/v1/invites/accept', () => json(200, family));

    expect(await acceptInvite(api.client, token)).toEqual({ ok: true, family });
    expect(await api.calls[0]!.json()).toEqual({ token });
  });

  it('si ya es miembro de esa familia, el error trae su código', async () => {
    const api = createFakeApi();
    api.on('POST', '/api/v1/invites/accept', () =>
      json(409, { statusCode: 409, message: 'Ya eres miembro', code: 'already_member' }),
    );

    const result = await acceptInvite(api.client, newToken());
    expect(result).toEqual({
      ok: false,
      error: { message: 'Ya eres miembro', fieldErrors: {}, code: 'already_member' },
    });
  });
});

describe('token de la invitación', () => {
  it('se lee del fragmento, decodificado y sin espacios', () => {
    expect(readInviteToken('#abc123')).toBe('abc123');
    expect(readInviteToken('#abc%2B123%20')).toBe('abc+123');
    expect(readInviteToken('#100%')).toBe('100%');
    expect(readInviteToken('')).toBeNull();
    expect(readInviteToken('#')).toBeNull();
  });

  it('el del fragmento se guarda para volver tras el login', () => {
    const storage = memoryStorage();
    const token = newToken();

    expect(resolveInviteToken(`#${token}`, storage)).toBe(token);
    expect(resolveInviteToken('', storage)).toBe(token);
  });

  it('uno nuevo en el fragmento reemplaza al guardado', () => {
    const storage = memoryStorage();
    const [first, second] = [newToken(), newToken()];
    resolveInviteToken(`#${first}`, storage);

    expect(resolveInviteToken(`#${second}`, storage)).toBe(second);
    expect(resolveInviteToken('', storage)).toBe(second);
  });

  it('al aceptar se olvida', () => {
    const storage = memoryStorage();
    resolveInviteToken(`#${newToken()}`, storage);
    clearInviteToken(storage);

    expect(resolveInviteToken('', storage)).toBeNull();
  });

  it('sin almacenamiento vale solo el del fragmento', () => {
    const token = newToken();
    expect(resolveInviteToken(`#${token}`, brokenStorage)).toBe(token);
    expect(resolveInviteToken('', brokenStorage)).toBeNull();
    expect(resolveInviteToken('', null)).toBeNull();
    expect(() => clearInviteToken(brokenStorage)).not.toThrow();
  });

  it('la caducidad se muestra como fecha en español', () => {
    // El separador entre fecha y hora («, » o « a las ») depende de la versión de ICU.
    const text = formatInviteExpiry('2026-12-22T19:40:00Z', 'UTC');
    expect(text).toMatch(/^22 de diciembre de 2026\b.*\b19:40$/);
  });
});
