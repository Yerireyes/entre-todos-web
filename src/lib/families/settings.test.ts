import { describe, expect, it } from 'vitest';
import { createFakeApi, json } from '../auth/fake-api.test-helper';
import type { Family } from './families';
import {
  cancelPendingChange,
  describePendingChange,
  familyChanges,
  formatEffectiveFrom,
  isEmptyChange,
  scheduledPeriod,
  updateFamily,
} from './settings';

const FAMILY_ID = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4e';
const PATH = `/api/v1/families/${FAMILY_ID}`;

function family(overrides: Partial<Family> = {}): Family {
  return {
    id: FAMILY_ID,
    name: 'Casa Reyes',
    timezone: 'America/Lima',
    weekStartsOn: 1,
    periodType: 'weekly',
    targetPoints: 100,
    settings: { childLogsRequireApproval: true, adultsCanManageCatalog: false },
    pendingChange: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    members: [],
    ...overrides,
  };
}

/** Formulario tal como lo envía la pantalla: las casillas marcadas llegan como `on`. */
function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const unchanged = {
  name: 'Casa Reyes',
  childLogsRequireApproval: 'on',
  timezone: 'America/Lima',
  weekStartsOn: '1',
  periodType: 'weekly',
  targetPoints: '100',
};

describe('ajustes de la familia', () => {
  it('sin cambios no hay nada que enviar', () => {
    const changes = familyChanges(family(), form(unchanged));
    expect(changes).toEqual({});
    expect(isEmptyChange(changes)).toBe(true);
  });

  it('envía solo lo que cambió, con los ajustes por separado', () => {
    const changes = familyChanges(
      family(),
      form({
        ...unchanged,
        name: '  Casa Reyes Díaz ',
        adultsCanManageCatalog: 'on',
        targetPoints: '120',
      }),
    );
    expect(changes).toEqual({
      name: 'Casa Reyes Díaz',
      settings: { adultsCanManageCatalog: true },
      targetPoints: 120,
    });
  });

  it('una casilla desmarcada es false y la meta vacía es «sin meta»', () => {
    const { childLogsRequireApproval: _, ...rest } = unchanged;
    const changes = familyChanges(family(), form({ ...rest, targetPoints: '' }));
    expect(changes).toEqual({
      settings: { childLogsRequireApproval: false },
      targetPoints: null,
    });
  });

  it('compara el periodo con lo programado: volver al valor vigente lo envía', () => {
    const pending = family({
      pendingChange: { effectiveFrom: '2026-12-21T05:00:00.000Z', targetPoints: 120 },
    });
    expect(scheduledPeriod(pending).targetPoints).toBe(120);

    // El formulario muestra lo programado: dejarlo así no cambia nada.
    expect(familyChanges(pending, form({ ...unchanged, targetPoints: '120' }))).toEqual({});
    // Volver a 100 (el vigente) se envía, y la API lo quita del cambio pendiente.
    expect(familyChanges(pending, form(unchanged))).toEqual({ targetPoints: 100 });
  });

  it('una meta programada «sin meta» cuenta como null', () => {
    const pending = family({
      pendingChange: { effectiveFrom: '2026-12-21T05:00:00.000Z', targetPoints: null },
    });
    expect(scheduledPeriod(pending)).toEqual({
      timezone: 'America/Lima',
      weekStartsOn: 1,
      periodType: 'weekly',
      targetPoints: null,
    });
  });

  it('una familia mensual no envía el periodo si no se cambia', () => {
    const monthly = family({ periodType: 'monthly' });
    expect(familyChanges(monthly, form({ ...unchanged, periodType: 'monthly' }))).toEqual({});
    expect(familyChanges(monthly, form({ ...unchanged, periodType: 'biweekly' }))).toEqual({
      periodType: 'biweekly',
    });
  });

  it('describe el cambio programado', () => {
    expect(
      describePendingChange({
        effectiveFrom: '2026-12-21T05:00:00.000Z',
        targetPoints: null,
        periodType: 'biweekly',
        weekStartsOn: 4,
        timezone: 'Europe/Madrid',
      }),
    ).toEqual([
      'Ya no habrá meta común: cada uno tendrá la suya.',
      'El periodo pasará a ser quincenal.',
      'La semana empezará el jueves.',
      'La zona horaria pasará a Europe/Madrid.',
    ]);
    expect(formatEffectiveFrom('2026-12-21T05:00:00.000Z', 'America/Lima')).toMatch(
      /lunes,? 21 de diciembre/,
    );
  });

  it('guarda los cambios y devuelve la familia', async () => {
    const api = createFakeApi();
    const updated = family({ name: 'Casa Reyes Díaz' });
    api.on('PATCH', PATH, () => json(200, updated));

    expect(await updateFamily(api.client, FAMILY_ID, { name: 'Casa Reyes Díaz' })).toEqual({
      ok: true,
      family: updated,
    });
    expect(await api.calls[0]?.json()).toEqual({ name: 'Casa Reyes Díaz' });
  });

  it('mientras se aplica un cambio, devuelve el aviso de la API', async () => {
    const api = createFakeApi();
    api.on('PATCH', PATH, () =>
      json(409, {
        statusCode: 409,
        code: 'period_change_in_progress',
        message: 'Se está aplicando el cambio de periodo. Inténtalo en unos minutos.',
      }),
    );

    const result = await updateFamily(api.client, FAMILY_ID, { targetPoints: 90 });
    expect(result).toEqual({
      ok: false,
      error: {
        message: 'Se está aplicando el cambio de periodo. Inténtalo en unos minutos.',
        fieldErrors: {},
        code: 'period_change_in_progress',
      },
    });
  });

  it('cancela el cambio programado', async () => {
    const api = createFakeApi();
    api.on(
      'DELETE',
      `${PATH}/pending-change`,
      () => new Response(null, { status: 204 }),
      () => json(403, { statusCode: 403, code: 'not_family_admin', message: 'No eres admin' }),
    );

    expect(await cancelPendingChange(api.client, FAMILY_ID)).toEqual({ ok: true });
    expect(await cancelPendingChange(api.client, FAMILY_ID)).toEqual({
      ok: false,
      error: { message: 'No eres admin', fieldErrors: {}, code: 'not_family_admin' },
    });
  });
});
