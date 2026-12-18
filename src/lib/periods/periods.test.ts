import { describe, expect, it } from 'vitest';
import { createFakeApi, json } from '../auth/fake-api.test-helper';
import type { CatalogTask } from '../catalog/catalog';
import type { Family, FamilyMember } from '../families/families';
import {
  canLogForOthers,
  createTaskLog,
  formatPeriod,
  getCurrentPeriod,
  isStaleLogFormError,
  logDayOptions,
  loggableMembers,
  progressBar,
  readTaskLogForm,
  taskOptions,
  type PeriodProgress,
  type TaskLog,
} from './periods';

const FAMILY_ID = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4e';
const KITCHEN = '0193b0a6-7c1e-7f3a-9d2b-000000000001';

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
    targetPoints: 60,
    settings: { childLogsRequireApproval: true, adultsCanManageCatalog: false },
    pendingChange: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    members,
  };
}

function task(overrides: Partial<CatalogTask> & Pick<CatalogTask, 'id' | 'name'>): CatalogTask {
  return {
    categoryId: KITCHEN,
    description: null,
    points: 2,
    estimatedMinutes: null,
    isDefault: true,
    active: true,
    ...overrides,
  };
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const progress: PeriodProgress = {
  period: { start: '2026-12-14T05:00:00.000Z', end: '2026-12-21T05:00:00.000Z' },
  familyTargetPoints: 60,
  members: [{ memberId: 'ana', targetPoints: 30, earnedPoints: 12, pendingPoints: 4, met: false }],
};

describe('progreso del periodo', () => {
  it('trae el periodo en curso', async () => {
    const api = createFakeApi();
    api.on('GET', `/api/v1/families/${FAMILY_ID}/periods/current`, () => json(200, progress));

    expect(await getCurrentPeriod(api.client, FAMILY_ID)).toEqual(progress);
  });

  it('una familia ajena o inexistente es null', async () => {
    const api = createFakeApi();
    api.on('GET', `/api/v1/families/${FAMILY_ID}/periods/current`, () =>
      json(404, { statusCode: 404, message: 'No existe', code: 'family_not_found' }),
    );

    expect(await getCurrentPeriod(api.client, FAMILY_ID)).toBeNull();
  });

  it('la barra muestra lo aprobado y lo pendiente sin pasar del total', () => {
    expect(progressBar({ targetPoints: 30, earnedPoints: 12, pendingPoints: 6 })).toEqual({
      earned: 0.4,
      pending: 0.2,
    });
    expect(progressBar({ targetPoints: 10, earnedPoints: 8, pendingPoints: 5 })).toEqual({
      earned: 0.8,
      pending: expect.closeTo(0.2) as number,
    });
    expect(progressBar({ targetPoints: 10, earnedPoints: 15, pendingPoints: 5 })).toEqual({
      earned: 1,
      pending: 0,
    });
  });

  it('una meta de 0 está cumplida', () => {
    expect(progressBar({ targetPoints: 0, earnedPoints: 0, pendingPoints: 0 })).toEqual({
      earned: 1,
      pending: 0,
    });
  });

  it('el intervalo se muestra en la zona de la familia, con el fin exclusivo', () => {
    // Del lunes 14 a medianoche al lunes 21 a medianoche en Lima: termina el domingo 20.
    expect(formatPeriod(progress.period, 'America/Lima')).toMatch(/^14.*20 de diciembre$/);
  });
});

describe('registrar una tarea', () => {
  it('envía el registro y devuelve el que guardó la API', async () => {
    const api = createFakeApi();
    const log: TaskLog = {
      id: 'log1',
      taskId: 't1',
      taskName: 'Sacar la basura',
      doneByMemberId: 'mateo',
      loggedByMemberId: 'ana',
      pointsAwarded: 2,
      doneAt: '2026-12-15T15:00:00.000Z',
      note: null,
      status: 'approved',
      reviewedByMemberId: null,
      reviewedAt: null,
      createdAt: '2026-12-15T15:00:00.000Z',
    };
    api.on('POST', `/api/v1/families/${FAMILY_ID}/task-logs`, () => json(201, log));

    const input = { taskId: 't1', doneByMemberId: 'mateo' };
    expect(await createTaskLog(api.client, FAMILY_ID, input)).toEqual({ ok: true, log });
    expect(await api.calls[0]!.json()).toEqual(input);
  });

  it('una fecha fuera del periodo trae su código y no obliga a recargar', async () => {
    const api = createFakeApi();
    api.on('POST', `/api/v1/families/${FAMILY_ID}/task-logs`, () =>
      json(422, { statusCode: 422, message: 'Fuera del periodo', code: 'log_outside_period' }),
    );

    const result = await createTaskLog(api.client, FAMILY_ID, { taskId: 't1' });
    expect(result).toEqual({
      ok: false,
      error: { message: 'Fuera del periodo', fieldErrors: {}, code: 'log_outside_period' },
    });
    if (!result.ok) expect(isStaleLogFormError(result.error)).toBe(false);
  });

  it('una tarea desactivada o un miembro dado de baja obligan a recargar', () => {
    for (const code of ['task_inactive', 'task_not_found', 'member_not_found'] as const) {
      expect(isStaleLogFormError({ message: 'x', fieldErrors: {}, code })).toBe(true);
    }
  });

  it('un adulto o admin registra por otros; un niño, no', () => {
    const me = (role: FamilyMember['role']) => family([member({ id: 'yo', role, isMe: true })]);

    expect(canLogForOthers(me('admin'))).toBe(true);
    expect(canLogForOthers(me('adult'))).toBe(true);
    expect(canLogForOthers(me('child'))).toBe(false);
    expect(canLogForOthers(family([member({ id: 'otro' })]))).toBe(false);
  });

  it('se puede registrar por los miembros activos, empezando por uno mismo', () => {
    const members = loggableMembers(
      family([
        member({ id: 'ana' }),
        member({ id: 'yo', isMe: true }),
        member({ id: 'baja', active: false }),
        member({ id: 'mateo', role: 'child' }),
      ]),
    );

    expect(members.map((m) => m.id)).toEqual(['yo', 'ana', 'mateo']);
  });

  it('solo se ofrecen tareas activas, agrupadas por categoría', () => {
    const groups = taskOptions(
      [
        { id: KITCHEN, name: 'Cocina', icon: '🍳' },
        { id: 'vacia', name: 'Vacía', icon: null },
      ],
      [
        task({ id: 't1', name: 'Poner la mesa' }),
        task({ id: 't2', name: 'Retirada', active: false }),
        task({ id: 't3', name: 'Pasear al perro', categoryId: null, points: 3 }),
      ],
    );

    expect(groups).toEqual([
      { label: '🍳 Cocina', options: [{ value: 't1', label: 'Poner la mesa · 2 pts' }] },
      { label: 'Sin categoría', options: [{ value: 't3', label: 'Pasear al perro · 3 pts' }] },
    ]);
  });
});

describe('día del registro', () => {
  // Miércoles 16 a las 10:00 en Lima; el periodo empezó el lunes 14 a medianoche.
  const now = new Date('2026-12-16T15:00:00.000Z');

  it('ofrece de hoy hacia atrás hasta el inicio del periodo', () => {
    expect(logDayOptions(progress.period.start, now, 'America/Lima')).toEqual([
      { value: '0', label: 'Hoy' },
      { value: '1', label: 'Ayer' },
      { value: '2', label: expect.stringMatching(/^Lunes,? 14 dic/) as string },
    ]);
  });

  it('el primer día del periodo solo ofrece hoy', () => {
    const justStarted = new Date('2026-12-14T06:00:00.000Z');
    expect(logDayOptions(progress.period.start, justStarted, 'America/Lima')).toEqual([
      { value: '0', label: 'Hoy' },
    ]);
  });

  it('hoy y por uno mismo se envía solo la tarea', () => {
    expect(readTaskLogForm(form({ taskId: 't1', daysAgo: '0', note: ' ' }), now)).toEqual({
      taskId: 't1',
    });
  });

  it('otro día se envía como ahora menos N días, con quién y la nota', () => {
    expect(
      readTaskLogForm(
        form({
          taskId: 't1',
          daysAgo: '2',
          doneByMemberId: 'mateo',
          note: ' Sin que se lo pidieran ',
        }),
        now,
      ),
    ).toEqual({
      taskId: 't1',
      doneByMemberId: 'mateo',
      doneAt: '2026-12-14T15:00:00.000Z',
      note: 'Sin que se lo pidieran',
    });
  });
});
