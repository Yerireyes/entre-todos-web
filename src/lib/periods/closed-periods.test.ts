import { describe, expect, it } from 'vitest';
import { createFakeApi, json } from '../auth/fake-api.test-helper';
import type { FamilyMember } from '../families/families';
import {
  listClosedPeriods,
  periodResultRows,
  periodSummary,
  type ClosedPeriod,
  type MemberPeriodResult,
} from './closed-periods';

const FAMILY_ID = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4e';
const PERIODS = `/api/v1/families/${FAMILY_ID}/periods`;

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

function result(memberId: string, met: boolean): MemberPeriodResult {
  return { memberId, targetPoints: 10, earnedPoints: met ? 12 : 4, met, penalties: [] };
}

const period: ClosedPeriod = {
  start: '2026-12-07T05:00:00.000Z',
  end: '2026-12-14T05:00:00.000Z',
  members: [result('ana', true), result('mateo', false)],
};

describe('historial de periodos', () => {
  it('pide la primera página sin cursor', async () => {
    const api = createFakeApi();
    const page = { items: [period], nextCursor: 'abc' };
    api.on('GET', PERIODS, () => json(200, page));

    expect(await listClosedPeriods(api.client, FAMILY_ID)).toEqual(page);
    expect(new URL(api.calls[0]!.url).search).toBe('');
  });

  it('la página siguiente envía el cursor tal cual', async () => {
    const api = createFakeApi();
    api.on('GET', PERIODS, () => json(200, { items: [], nextCursor: null }));

    await listClosedPeriods(api.client, FAMILY_ID, 'eyJpZCI6MX0=', 10);
    const url = new URL(api.calls[0]!.url);
    expect(Object.fromEntries(url.searchParams)).toEqual({ cursor: 'eyJpZCI6MX0=', limit: '10' });
  });

  it('si falla lanza el error, para que la consulta lo muestre', async () => {
    const api = createFakeApi();
    api.on('GET', PERIODS, () => json(500, { statusCode: 500, message: 'Error' }));

    await expect(listClosedPeriods(api.client, FAMILY_ID)).rejects.toThrow('500');
  });
});

describe('mostrar un periodo cerrado', () => {
  it('resume cuántos llegaron a la meta', () => {
    expect(periodSummary(period)).toBe('1 de 2 llegaron a la meta');
    expect(periodSummary({ members: [result('a', true), result('b', true)] })).toBe(
      'Todos llegaron a la meta',
    );
    expect(periodSummary({ members: [result('a', true)] })).toBe('Llegó a la meta');
    expect(periodSummary({ members: [result('a', false), result('b', false)] })).toBe(
      'Nadie llegó a la meta',
    );
    expect(periodSummary({ members: [] })).toBe('Nadie se evaluó');
  });

  it('cruza los resultados con los miembros, incluidos los dados de baja', () => {
    const members = [
      member({ id: 'ana', displayName: 'Ana', isMe: true, color: '#e11d48' }),
      member({ id: 'mateo', displayName: 'Mateo', role: 'child', active: false }),
    ];
    const withGone = { members: [...period.members, result('ido', false)] };

    expect(
      periodResultRows(withGone, members).map(({ name, inactive, color }) => ({
        name,
        inactive,
        color,
      })),
    ).toEqual([
      { name: 'Ana (tú)', inactive: false, color: '#e11d48' },
      { name: 'Mateo', inactive: true, color: null },
      { name: 'Alguien', inactive: true, color: null },
    ]);
  });
});
