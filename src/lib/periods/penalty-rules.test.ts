import { describe, expect, it } from 'vitest';
import { createFakeApi, json } from '../auth/fake-api.test-helper';
import {
  createPenaltyRule,
  describeRulePenalty,
  describeRuleTrigger,
  isStaleRulesError,
  listPenaltyCatalog,
  listPenaltyRules,
  penaltyChanges,
  readPenaltyForm,
  readRuleForm,
  ruleChanges,
  updatePenalty,
  upsertById,
  type Penalty,
  type PenaltyRule,
} from './penalty-rules';

const FAMILY_ID = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4e';
const PENALTY_ID = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c50';
const BASE = `/api/v1/families/${FAMILY_ID}`;

const penalty: Penalty = {
  id: PENALTY_ID,
  name: 'Sin postre',
  description: null,
  isDefault: true,
  active: true,
};

const rule: PenaltyRule = {
  id: '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c51',
  name: 'Dos semanas seguidas',
  mode: 'consecutive',
  missesRequired: 2,
  windowPeriods: null,
  penalty: null,
  active: true,
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe('catálogo de penitencias', () => {
  it('lista las penitencias y las reglas', async () => {
    const api = createFakeApi();
    api.on('GET', `${BASE}/penalties`, () => json(200, { penalties: [penalty] }));
    api.on('GET', `${BASE}/penalty-rules`, () => json(200, { rules: [rule] }));

    expect(await listPenaltyCatalog(api.client, FAMILY_ID)).toEqual([penalty]);
    expect(await listPenaltyRules(api.client, FAMILY_ID)).toEqual([rule]);
  });

  it('lee el alta: la descripción vacía es null', () => {
    expect(readPenaltyForm(form({ name: ' Lavar el coche ', description: '  ' }))).toEqual({
      name: 'Lavar el coche',
      description: null,
    });
  });

  it('al editar envía solo lo que cambió', () => {
    expect(penaltyChanges(penalty, form({ name: 'Sin postre', description: '' }))).toEqual({});
    expect(
      penaltyChanges(penalty, form({ name: 'Sin postre ni dulces', description: 'Una semana' })),
    ).toEqual({ name: 'Sin postre ni dulces', description: 'Una semana' });
  });

  it('un nombre repetido vuelve con su código y su campo', async () => {
    const api = createFakeApi();
    api.on('PATCH', `${BASE}/penalties/${PENALTY_ID}`, () =>
      json(409, {
        statusCode: 409,
        code: 'penalty_name_taken',
        message: 'Ya hay una penitencia con ese nombre',
      }),
    );
    const result = await updatePenalty(api.client, FAMILY_ID, PENALTY_ID, { name: 'Sin tele' });
    expect(result).toEqual({
      ok: false,
      error: {
        message: 'Ya hay una penitencia con ese nombre',
        fieldErrors: {},
        code: 'penalty_name_taken',
      },
    });
  });

  it('upsertById reemplaza o añade al final', () => {
    const retired = { ...penalty, active: false };
    const other = { ...penalty, id: 'otra', name: 'Lavar el coche' };
    expect(upsertById([penalty], retired)).toEqual([retired]);
    expect(upsertById([penalty], other)).toEqual([penalty, other]);
  });
});

describe('reglas de penitencias', () => {
  it('en modo seguido no envía ventana; sin penitencia es «al azar»', () => {
    expect(
      readRuleForm(
        form({
          name: 'Dos seguidas',
          mode: 'consecutive',
          missesRequired: '2',
          windowPeriods: '5',
          penaltyId: '',
        }),
      ),
    ).toEqual({
      name: 'Dos seguidas',
      mode: 'consecutive',
      missesRequired: 2,
      windowPeriods: null,
      penaltyId: null,
    });
  });

  it('crea una regla con ventana y penitencia fija', async () => {
    const api = createFakeApi();
    const created = { ...rule, mode: 'window' as const, missesRequired: 3, windowPeriods: 5 };
    api.on('POST', `${BASE}/penalty-rules`, () => json(201, created));

    const input = readRuleForm(
      form({
        name: 'Dos semanas seguidas',
        mode: 'window',
        missesRequired: '3',
        windowPeriods: '5',
        penaltyId: PENALTY_ID,
      }),
    );
    expect(await createPenaltyRule(api.client, FAMILY_ID, input)).toEqual({
      ok: true,
      rule: created,
    });
    expect(await api.calls[0]?.json()).toEqual({
      name: 'Dos semanas seguidas',
      mode: 'window',
      missesRequired: 3,
      windowPeriods: 5,
      penaltyId: PENALTY_ID,
    });
  });

  it('al editar: pasar a ventana envía la ventana; elegir «al azar» envía null', () => {
    const fixed = { ...rule, penalty: { id: PENALTY_ID, name: 'Sin postre', active: true } };
    const unchanged = {
      name: fixed.name,
      mode: 'consecutive',
      missesRequired: '2',
      penaltyId: PENALTY_ID,
    };
    expect(ruleChanges(fixed, form(unchanged))).toEqual({});
    expect(ruleChanges(fixed, form({ ...unchanged, mode: 'window', windowPeriods: '4' }))).toEqual({
      mode: 'window',
      windowPeriods: 4,
    });
    expect(ruleChanges(fixed, form({ ...unchanged, penaltyId: '' }))).toEqual({ penaltyId: null });

    const windowed = { ...rule, mode: 'window' as const, windowPeriods: 4 };
    expect(
      ruleChanges(
        windowed,
        form({ ...unchanged, penaltyId: '', mode: 'window', windowPeriods: '4' }),
      ),
    ).toEqual({});
    expect(ruleChanges(windowed, form({ ...unchanged, penaltyId: '' }))).toEqual({
      mode: 'consecutive',
    });
  });

  it('describe cuándo salta y qué penitencia toca', () => {
    expect(describeRuleTrigger(rule)).toBe('2 periodos seguidos sin llegar a la meta');
    expect(describeRuleTrigger({ ...rule, missesRequired: 1 })).toBe(
      'Cada periodo sin llegar a la meta',
    );
    expect(describeRuleTrigger({ mode: 'window', missesRequired: 3, windowPeriods: 5 })).toBe(
      '3 de los últimos 5 periodos sin llegar a la meta',
    );

    expect(describeRulePenalty(rule)).toEqual({
      text: 'Una al azar entre las activas',
      warning: false,
    });
    expect(
      describeRulePenalty({ penalty: { id: PENALTY_ID, name: 'Sin postre', active: false } }),
    ).toEqual({
      text: '«Sin postre» está retirada: tocará una al azar entre las activas',
      warning: true,
    });
  });

  it('reconoce los errores que piden recargar', () => {
    expect(
      isStaleRulesError({ message: '', fieldErrors: {}, code: 'penalty_rule_not_found' }),
    ).toBe(true);
    expect(isStaleRulesError({ message: '', fieldErrors: {}, code: 'invalid_penalty_rule' })).toBe(
      false,
    );
  });
});
