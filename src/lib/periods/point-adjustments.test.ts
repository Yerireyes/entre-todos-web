import { describe, expect, it } from 'vitest';
import { createFakeApi, json } from '../auth/fake-api.test-helper';
import type { Family, FamilyMember } from '../families/families';
import {
  adjustableMembers,
  canAdjustPoints,
  createPointAdjustment,
  formatAdjustmentPoints,
  isStaleAdjustmentError,
  listPointAdjustments,
  readAdjustmentFilters,
  readAdjustmentForm,
  type PointAdjustment,
} from './point-adjustments';

const FAMILY_ID = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4e';
const ADJUSTMENTS = `/api/v1/families/${FAMILY_ID}/point-adjustments`;

function member(overrides: Partial<FamilyMember> & Pick<FamilyMember, 'id'>): FamilyMember {
  return {
    displayName: overrides.id,
    role: 'adult',
    capacityPercent: 100,
    targetPoints: null,
    color: null,
    avatarUrl: null,
    hasAccount: true,
    isMe: false,
    active: true,
    ...overrides,
  };
}

function family(members: FamilyMember[]): Family {
  return {
    id: FAMILY_ID,
    name: 'Casa Reyes',
    timezone: 'America/Lima',
    weekStartsOn: 1,
    periodType: 'weekly',
    targetPoints: null,
    settings: { childLogsRequireApproval: true, adultsCanManageCatalog: false },
    pendingChange: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    members,
  };
}

/** Familia en la que el usuario tiene ese rol, con Beto (adulto), Mateo (niño) y Lía (de baja). */
function as(role: FamilyMember['role'], active = true): Family {
  return family([
    member({ id: 'yo', role, isMe: true, active }),
    member({ id: 'beto' }),
    member({ id: 'mateo', role: 'child' }),
    member({ id: 'lia', role: 'child', active: false }),
  ]);
}

const adjustment: PointAdjustment = {
  id: 'adj1',
  memberId: 'mateo',
  points: 5,
  reason: 'Ayudó a la abuela con la mudanza',
  effectiveAt: '2026-12-16T15:00:00.000Z',
  createdByMemberId: 'yo',
  createdAt: '2026-12-16T15:00:00.000Z',
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

describe('listado de ajustes', () => {
  it('pide la primera página del miembro y sin cursor', async () => {
    const api = createFakeApi();
    const page = { items: [adjustment], nextCursor: 'abc' };
    api.on('GET', ADJUSTMENTS, () => json(200, page));

    expect(await listPointAdjustments(api.client, FAMILY_ID, { memberId: 'mateo' })).toEqual(page);
    const url = new URL(api.calls[0]!.url);
    expect(Object.fromEntries(url.searchParams)).toEqual({ memberId: 'mateo' });
  });

  it('la página siguiente envía el cursor tal cual', async () => {
    const api = createFakeApi();
    api.on('GET', ADJUSTMENTS, () => json(200, { items: [], nextCursor: null }));

    await listPointAdjustments(api.client, FAMILY_ID, {}, 'eyJpZCI6MX0=', 20);
    const url = new URL(api.calls[0]!.url);
    expect(Object.fromEntries(url.searchParams)).toEqual({ cursor: 'eyJpZCI6MX0=', limit: '20' });
  });

  it('si falla lanza el error, para que la consulta lo muestre', async () => {
    const api = createFakeApi();
    api.on('GET', ADJUSTMENTS, () => json(500, { statusCode: 500, message: 'Error' }));

    await expect(listPointAdjustments(api.client, FAMILY_ID, {})).rejects.toThrow('500');
  });

  it('el filtro de la URL descarta lo que no es un id', () => {
    expect(readAdjustmentFilters({ memberId: 'mateo' })).toEqual({ memberId: 'mateo' });
    expect(readAdjustmentFilters({ memberId: '' })).toEqual({});
    expect(readAdjustmentFilters({ memberId: 3 })).toEqual({});
  });
});

describe('dar un bono o un descuento', () => {
  it('envía el ajuste y devuelve el que guardó la API', async () => {
    const api = createFakeApi();
    api.on('POST', ADJUSTMENTS, () => json(201, adjustment));

    const input = { memberId: 'mateo', points: 5, reason: 'Ayudó a la abuela con la mudanza' };
    expect(await createPointAdjustment(api.client, FAMILY_ID, input)).toEqual({
      ok: true,
      adjustment,
    });
    expect(await api.calls[0]!.json()).toEqual(input);
  });

  it('el descuento se envía con signo negativo y el motivo sin espacios de más', () => {
    expect(
      readAdjustmentForm(
        form({ memberId: 'beto', kind: 'discount', amount: '3', reason: '  Se olvidó  ' }),
      ),
    ).toEqual({ memberId: 'beto', points: -3, reason: 'Se olvidó' });
    expect(readAdjustmentForm(form({ memberId: 'beto', kind: 'bonus', amount: '10' }))).toEqual({
      memberId: 'beto',
      points: 10,
      reason: '',
    });
  });

  it('una cantidad vacía o no numérica se envía como 0, para que la API la rechace', () => {
    expect(readAdjustmentForm(form({ kind: 'bonus', amount: '' })).points).toBe(0);
    expect(readAdjustmentForm(form({ kind: 'bonus', amount: 'mucho' })).points).toBe(0);
  });

  it('si el miembro se dio de baja mientras tanto, hay que recargar la familia', async () => {
    const api = createFakeApi();
    api.on('POST', ADJUSTMENTS, () =>
      json(404, { statusCode: 404, message: 'Ese miembro ya no está', code: 'member_not_found' }),
    );

    const result = await createPointAdjustment(api.client, FAMILY_ID, {
      memberId: 'lia',
      points: 2,
      reason: 'Bien hecho',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.message).toBe('Ese miembro ya no está');
    expect(isStaleAdjustmentError(result.error)).toBe(true);
    expect(
      isStaleAdjustmentError({ message: 'x', fieldErrors: {}, code: 'cannot_adjust_points' }),
    ).toBe(false);
  });

  it('solo un admin activo ajusta puntos', () => {
    expect(canAdjustPoints(as('admin'))).toBe(true);
    expect(canAdjustPoints(as('adult'))).toBe(false);
    expect(canAdjustPoints(as('child'))).toBe(false);
    expect(canAdjustPoints(as('admin', false))).toBe(false);
  });

  it('se elige entre los activos, sin el propio admin', () => {
    expect(adjustableMembers(as('admin')).map((item) => item.id)).toEqual(['beto', 'mateo']);
  });
});

describe('mostrar un ajuste', () => {
  it('los puntos llevan su signo', () => {
    expect(formatAdjustmentPoints(5)).toBe('+5 pts');
    expect(formatAdjustmentPoints(-3)).toBe('−3 pts');
  });
});
