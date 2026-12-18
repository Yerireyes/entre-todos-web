import { describe, expect, it } from 'vitest';
import { createFakeApi, json } from '../auth/fake-api.test-helper';
import type { Family, FamilyMember } from '../families/families';
import type { TaskLog } from './periods';
import {
  canReview,
  formatLogDate,
  isReviewer,
  isStaleReviewError,
  listTaskLogs,
  logAuthors,
  readTaskLogFilters,
  reviewTaskLog,
} from './task-logs';

const FAMILY_ID = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4e';
const LOGS = `/api/v1/families/${FAMILY_ID}/task-logs`;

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
function as(role: FamilyMember['role']): Family {
  return family([member({ id: 'yo', role, isMe: true }), member({ id: 'mateo', role: 'child' })]);
}

const log: TaskLog = {
  id: 'log1',
  taskId: 't1',
  taskName: 'Poner la mesa',
  doneByMemberId: 'mateo',
  loggedByMemberId: 'mateo',
  pointsAwarded: 2,
  doneAt: '2026-12-15T20:14:00.000Z',
  note: null,
  status: 'pending',
  reviewedByMemberId: null,
  reviewedAt: null,
  createdAt: '2026-12-15T20:14:00.000Z',
};

describe('historial de registros', () => {
  it('pide la primera página con los filtros y sin cursor', async () => {
    const api = createFakeApi();
    const page = { items: [log], nextCursor: 'abc' };
    api.on('GET', LOGS, () => json(200, page));

    expect(
      await listTaskLogs(api.client, FAMILY_ID, { status: 'pending', memberId: 'mateo' }),
    ).toEqual(page);
    const url = new URL(api.calls[0]!.url);
    expect(Object.fromEntries(url.searchParams)).toEqual({ status: 'pending', memberId: 'mateo' });
  });

  it('la página siguiente envía el cursor tal cual', async () => {
    const api = createFakeApi();
    api.on('GET', LOGS, () => json(200, { items: [], nextCursor: null }));

    await listTaskLogs(api.client, FAMILY_ID, {}, 'eyJpZCI6MX0=', 20);
    const url = new URL(api.calls[0]!.url);
    expect(Object.fromEntries(url.searchParams)).toEqual({ cursor: 'eyJpZCI6MX0=', limit: '20' });
  });

  it('si falla lanza el error, para que la consulta lo muestre', async () => {
    const api = createFakeApi();
    api.on('GET', LOGS, () => json(500, { statusCode: 500, message: 'Error' }));

    await expect(listTaskLogs(api.client, FAMILY_ID, {})).rejects.toThrow('500');
  });

  it('los filtros de la URL descartan lo que la API no acepta', () => {
    expect(readTaskLogFilters({ status: 'pending', memberId: 'mateo' })).toEqual({
      status: 'pending',
      memberId: 'mateo',
    });
    expect(readTaskLogFilters({ status: 'borrado', memberId: '' })).toEqual({});
    expect(readTaskLogFilters({ memberId: 3 })).toEqual({});
  });
});

describe('revisar un registro', () => {
  it('envía la decisión y devuelve el registro revisado', async () => {
    const api = createFakeApi();
    const reviewed = { ...log, status: 'approved', reviewedByMemberId: 'ana' };
    api.on('POST', `${LOGS}/log1/review`, () => json(200, reviewed));

    expect(await reviewTaskLog(api.client, FAMILY_ID, 'log1', 'approved')).toEqual({
      ok: true,
      log: reviewed,
    });
    expect(await api.calls[0]!.json()).toEqual({ status: 'approved' });
  });

  it('si otro adulto se adelantó, hay que recargar la lista', async () => {
    const api = createFakeApi();
    api.on('POST', `${LOGS}/log1/review`, () =>
      json(409, {
        statusCode: 409,
        message: 'Ya se revisó',
        code: 'task_log_already_reviewed',
      }),
    );

    const result = await reviewTaskLog(api.client, FAMILY_ID, 'log1', 'rejected');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.message).toBe('Ya se revisó');
    expect(isStaleReviewError(result.error)).toBe(true);
    expect(
      isStaleReviewError({ message: 'x', fieldErrors: {}, code: 'cannot_review_task_log' }),
    ).toBe(false);
  });

  it('revisan los adultos y admins, nunca un niño', () => {
    expect(isReviewer(as('admin'))).toBe(true);
    expect(isReviewer(as('adult'))).toBe(true);
    expect(isReviewer(as('child'))).toBe(false);
    expect(canReview(as('adult'), log)).toBe(true);
    expect(canReview(as('child'), log)).toBe(false);
  });

  it('nadie revisa lo propio ni lo que ya se revisó', () => {
    const adult = family([member({ id: 'yo', isMe: true })]);

    expect(canReview(adult, { ...log, doneByMemberId: 'yo' })).toBe(false);
    expect(canReview(adult, { ...log, status: 'approved' })).toBe(false);
  });
});

describe('mostrar un registro', () => {
  const members = [
    member({ id: 'ana', displayName: 'Ana', isMe: true }),
    member({ id: 'mateo', displayName: 'Mateo', role: 'child' }),
  ];

  it('dice quién la hizo y, si fue otro, quién la registró', () => {
    expect(logAuthors(log, members)).toBe('Mateo');
    expect(logAuthors({ doneByMemberId: 'mateo', loggedByMemberId: 'ana' }, members)).toBe(
      'Mateo · registró Ana (tú)',
    );
    expect(logAuthors({ doneByMemberId: 'ido', loggedByMemberId: 'ido' }, members)).toBe('Alguien');
  });

  it('la fecha va en la zona de la familia', () => {
    // 20:14 UTC son las 15:14 en Lima.
    expect(formatLogDate(log.doneAt, 'America/Lima')).toMatch(/^mar\.?,? 15 dic.*15:14$/);
  });
});
