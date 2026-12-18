import { describe, expect, it } from 'vitest';
import { createFakeApi, json } from '../auth/fake-api.test-helper';
import type { Family, FamilyMember } from '../families/families';
import {
  canForgive,
  canResolve,
  isStalePenaltyError,
  listPenalties,
  memberName,
  penaltyOrigin,
  readPenaltyFilters,
  readResolveInput,
  resolvePenalty,
  type PenaltyAssignment,
} from './penalties';

const FAMILY_ID = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4e';
const PENALTIES = `/api/v1/families/${FAMILY_ID}/penalty-assignments`;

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

/** Familia en la que el usuario tiene ese rol, con un niño, Mateo. */
function as(role: FamilyMember['role'], active = true): Family {
  return family([
    member({ id: 'yo', role, isMe: true, active }),
    member({ id: 'mateo', role: 'child' }),
  ]);
}

const assignment: PenaltyAssignment = {
  id: 'pa1',
  memberId: 'mateo',
  penalty: { id: 'p1', name: 'Día sin pantallas', description: 'Un día entero sin pantallas' },
  ruleName: 'Dos periodos seguidos sin llegar a la meta',
  // Del lunes 7 a medianoche al lunes 14 a medianoche en Lima.
  period: { start: '2026-12-07T05:00:00.000Z', end: '2026-12-14T05:00:00.000Z' },
  status: 'pending',
  dueAt: null,
  resolvedAt: null,
  resolvedByMemberId: null,
  note: null,
  createdAt: '2026-12-14T05:05:00.000Z',
};

describe('listado de penitencias', () => {
  it('pide la primera página con los filtros y sin cursor', async () => {
    const api = createFakeApi();
    const page = { items: [assignment], nextCursor: 'abc' };
    api.on('GET', PENALTIES, () => json(200, page));

    expect(
      await listPenalties(api.client, FAMILY_ID, { status: 'pending', memberId: 'mateo' }),
    ).toEqual(page);
    const url = new URL(api.calls[0]!.url);
    expect(Object.fromEntries(url.searchParams)).toEqual({ status: 'pending', memberId: 'mateo' });
  });

  it('la página siguiente envía el cursor tal cual', async () => {
    const api = createFakeApi();
    api.on('GET', PENALTIES, () => json(200, { items: [], nextCursor: null }));

    await listPenalties(api.client, FAMILY_ID, {}, 'eyJpZCI6MX0=', 20);
    const url = new URL(api.calls[0]!.url);
    expect(Object.fromEntries(url.searchParams)).toEqual({ cursor: 'eyJpZCI6MX0=', limit: '20' });
  });

  it('si falla lanza el error, para que la consulta lo muestre', async () => {
    const api = createFakeApi();
    api.on('GET', PENALTIES, () => json(500, { statusCode: 500, message: 'Error' }));

    await expect(listPenalties(api.client, FAMILY_ID, {})).rejects.toThrow('500');
  });

  it('los filtros de la URL descartan lo que la API no acepta', () => {
    expect(readPenaltyFilters({ status: 'forgiven', memberId: 'mateo' })).toEqual({
      status: 'forgiven',
      memberId: 'mateo',
    });
    expect(readPenaltyFilters({ status: 'approved', memberId: '' })).toEqual({});
    expect(readPenaltyFilters({ memberId: 3 })).toEqual({});
  });
});

describe('resolver una penitencia', () => {
  it('envía la resolución con la nota y devuelve la penitencia resuelta', async () => {
    const api = createFakeApi();
    const resolved = { ...assignment, status: 'done', resolvedByMemberId: 'yo', note: 'Bien' };
    api.on('POST', `${PENALTIES}/pa1/resolve`, () => json(200, resolved));

    expect(
      await resolvePenalty(api.client, FAMILY_ID, 'pa1', { resolution: 'done', note: 'Bien' }),
    ).toEqual({ ok: true, assignment: resolved });
    expect(await api.calls[0]!.json()).toEqual({ resolution: 'done', note: 'Bien' });
  });

  it('la nota vacía no se envía', () => {
    expect(readResolveInput('forgiven', '   ')).toEqual({ resolution: 'forgiven' });
    expect(readResolveInput('done', ' Lo hizo ')).toEqual({ resolution: 'done', note: 'Lo hizo' });
  });

  it('si otro adulto se adelantó, hay que recargar la lista', async () => {
    const api = createFakeApi();
    api.on('POST', `${PENALTIES}/pa1/resolve`, () =>
      json(409, { statusCode: 409, message: 'Ya se resolvió', code: 'penalty_already_resolved' }),
    );

    const result = await resolvePenalty(api.client, FAMILY_ID, 'pa1', { resolution: 'done' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.message).toBe('Ya se resolvió');
    expect(isStalePenaltyError(result.error)).toBe(true);
    expect(
      isStalePenaltyError({ message: 'x', fieldErrors: {}, code: 'penalty_assignment_not_found' }),
    ).toBe(true);
    expect(
      isStalePenaltyError({ message: 'x', fieldErrors: {}, code: 'cannot_resolve_penalty' }),
    ).toBe(false);
  });

  it('resuelven los adultos y admins activos; solo un admin perdona', () => {
    expect(canResolve(as('admin'), assignment)).toBe(true);
    expect(canForgive(as('admin'), assignment)).toBe(true);
    expect(canResolve(as('adult'), assignment)).toBe(true);
    expect(canForgive(as('adult'), assignment)).toBe(false);
    expect(canResolve(as('child'), assignment)).toBe(false);
    expect(canResolve(as('admin', false), assignment)).toBe(false);
  });

  it('nadie resuelve las suyas ni las que ya se resolvieron', () => {
    expect(canResolve(as('admin'), { ...assignment, memberId: 'yo' })).toBe(false);
    expect(canForgive(as('admin'), { ...assignment, memberId: 'yo' })).toBe(false);
    expect(canResolve(as('admin'), { ...assignment, status: 'forgiven' })).toBe(false);
  });
});

describe('mostrar una penitencia', () => {
  it('el origen dice la regla y el periodo, con el fin exclusivo', () => {
    expect(penaltyOrigin(assignment, 'America/Lima')).toMatch(
      /^Por: Dos periodos seguidos sin llegar a la meta · 7.*13 de diciembre$/,
    );
  });

  it('el origen muestra solo lo que llega', () => {
    expect(penaltyOrigin({ ruleName: 'Regla', period: null }, 'America/Lima')).toBe('Por: Regla');
    expect(penaltyOrigin({ ...assignment, ruleName: null }, 'America/Lima')).toMatch(
      /^Por: 7.*13 de diciembre$/,
    );
    expect(penaltyOrigin({ ruleName: null, period: null }, 'America/Lima')).toBeNull();
  });

  it('el nombre del miembro marca al usuario y a quien ya no está', () => {
    const members = [
      member({ id: 'ana', displayName: 'Ana', isMe: true }),
      member({ id: 'mateo', displayName: 'Mateo', role: 'child' }),
    ];
    expect(memberName('mateo', members)).toBe('Mateo');
    expect(memberName('ana', members)).toBe('Ana (tú)');
    expect(memberName('ido', members)).toBe('Alguien');
    expect(memberName(null, members)).toBe('Alguien');
  });
});
