import type { Client } from 'openapi-fetch';
import { ApiResponseError, toFormFailure, type FormFailure } from '../api/errors';
import type { components, paths } from '../api/schema';

type Schemas = components['schemas'];
type ApiClient = Client<paths>;

/** Penitencia del catálogo de la familia (no confundir con una asignada, `PenaltyAssignment`). */
export type Penalty = Schemas['Penalty'];
export type CreatePenaltyInput = Schemas['CreatePenaltyBody'];
export type UpdatePenaltyInput = Schemas['UpdatePenaltyBody'];

export type PenaltyRule = Schemas['PenaltyRule'];
export type RuleMode = PenaltyRule['mode'];
export type CreateRuleInput = Schemas['CreatePenaltyRuleBody'];
export type UpdateRuleInput = Schemas['UpdatePenaltyRuleBody'];

export type PenaltyResult = { ok: true; penalty: Penalty } | { ok: false; error: FormFailure };
export type RuleResult = { ok: true; rule: PenaltyRule } | { ok: false; error: FormFailure };

/** Límites que valida la API, para los atributos de los campos y sus pistas. */
export const PENALTY_NAME_MIN = 2;
export const PENALTY_NAME_MAX = 60;
export const PENALTY_DESCRIPTION_MAX = 280;
export const RULE_NAME_MIN = 2;
export const RULE_NAME_MAX = 80;
export const MISSES_MIN = 1;
export const MISSES_MAX = 12;
export const WINDOW_MIN = 1;
export const WINDOW_MAX = 24;

export const RULE_MODE_LABELS: Record<RuleMode, string> = {
  consecutive: 'Periodos seguidos',
  window: 'Dentro de una ventana de periodos',
};

/** Catálogo de penitencias: activas e inactivas, primero las del catálogo base. */
export async function listPenaltyCatalog(client: ApiClient, familyId: string): Promise<Penalty[]> {
  const { data, response } = await client.GET('/api/v1/families/{familyId}/penalties', {
    params: { path: { familyId } },
  });
  if (!data) throw new ApiResponseError(response.status);
  return data.penalties;
}

export async function createPenalty(
  client: ApiClient,
  familyId: string,
  input: CreatePenaltyInput,
): Promise<PenaltyResult> {
  const { data, error, response } = await client.POST('/api/v1/families/{familyId}/penalties', {
    params: { path: { familyId } },
    body: input,
  });
  if (data) return { ok: true, penalty: data };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/** Cambia solo lo enviado; `active: false` la retira sin tocar las ya asignadas. */
export async function updatePenalty(
  client: ApiClient,
  familyId: string,
  penaltyId: string,
  changes: UpdatePenaltyInput,
): Promise<PenaltyResult> {
  const { data, error, response } = await client.PATCH(
    '/api/v1/families/{familyId}/penalties/{penaltyId}',
    { params: { path: { familyId, penaltyId } }, body: changes },
  );
  if (data) return { ok: true, penalty: data };
  return { ok: false, error: toFormFailure(error, response.status) };
}

export async function listPenaltyRules(
  client: ApiClient,
  familyId: string,
): Promise<PenaltyRule[]> {
  const { data, response } = await client.GET('/api/v1/families/{familyId}/penalty-rules', {
    params: { path: { familyId } },
  });
  if (!data) throw new ApiResponseError(response.status);
  return data.rules;
}

export async function createPenaltyRule(
  client: ApiClient,
  familyId: string,
  input: CreateRuleInput,
): Promise<RuleResult> {
  const { data, error, response } = await client.POST('/api/v1/families/{familyId}/penalty-rules', {
    params: { path: { familyId } },
    body: input,
  });
  if (data) return { ok: true, rule: data };
  return { ok: false, error: toFormFailure(error, response.status) };
}

export async function updatePenaltyRule(
  client: ApiClient,
  familyId: string,
  ruleId: string,
  changes: UpdateRuleInput,
): Promise<RuleResult> {
  const { data, error, response } = await client.PATCH(
    '/api/v1/families/{familyId}/penalty-rules/{ruleId}',
    { params: { path: { familyId, ruleId } }, body: changes },
  );
  if (data) return { ok: true, rule: data };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/** Errores tras los que la lista en pantalla está desactualizada: se recarga. */
export function isStaleRulesError(failure: FormFailure): boolean {
  return failure.code === 'penalty_not_found' || failure.code === 'penalty_rule_not_found';
}

/** Pone el elemento guardado en su sitio de la lista (o al final si es nuevo). */
export function upsertById<T extends { id: string }>(items: readonly T[], item: T): T[] {
  return items.some((current) => current.id === item.id)
    ? items.map((current) => (current.id === item.id ? item : current))
    : [...items, item];
}

const text = (form: FormData, key: string) => String(form.get(key) ?? '').trim();

/** Lee el alta de una penitencia; la descripción vacía es `null`. */
export function readPenaltyForm(form: FormData): CreatePenaltyInput {
  const description = text(form, 'description');
  return { name: text(form, 'name'), description: description === '' ? null : description };
}

/** Solo lo que cambió al editar una penitencia. Vacío: nada que guardar. */
export function penaltyChanges(penalty: Penalty, form: FormData): UpdatePenaltyInput {
  const next = readPenaltyForm(form);
  const changes: UpdatePenaltyInput = {};
  if (next.name !== penalty.name) changes.name = next.name;
  if (next.description !== penalty.description) changes.description = next.description;
  return changes;
}

/**
 * Lee el alta de una regla. La ventana solo se envía en modo `window`; la penitencia vacía es
 * `null` («una al azar entre las activas»).
 */
export function readRuleForm(form: FormData): CreateRuleInput {
  const mode: RuleMode = form.get('mode') === 'window' ? 'window' : 'consecutive';
  const penaltyId = text(form, 'penaltyId');
  return {
    name: text(form, 'name'),
    mode,
    missesRequired: Number(text(form, 'missesRequired')),
    windowPeriods: mode === 'window' ? Number(text(form, 'windowPeriods')) : null,
    penaltyId: penaltyId === '' ? null : penaltyId,
  };
}

/**
 * Solo lo que cambió al editar una regla. Al pasar a `window` se envía siempre la ventana (la API
 * la exige); al pasar a `consecutive` la quita ella sola.
 */
export function ruleChanges(rule: PenaltyRule, form: FormData): UpdateRuleInput {
  const next = readRuleForm(form);
  const changes: UpdateRuleInput = {};
  if (next.name !== rule.name) changes.name = next.name;
  if (next.mode !== rule.mode) changes.mode = next.mode;
  if (next.missesRequired !== rule.missesRequired) changes.missesRequired = next.missesRequired;
  if (next.mode === 'window' && (next.windowPeriods !== rule.windowPeriods || changes.mode)) {
    changes.windowPeriods = next.windowPeriods;
  }
  if (next.penaltyId !== (rule.penalty?.id ?? null)) changes.penaltyId = next.penaltyId;
  return changes;
}

const periods = (count: number) => (count === 1 ? '1 periodo' : `${count} periodos`);

/** Cuándo salta la regla: «2 periodos seguidos sin llegar a la meta». */
export function describeRuleTrigger(
  rule: Pick<PenaltyRule, 'mode' | 'missesRequired' | 'windowPeriods'>,
): string {
  if (rule.mode === 'window' && rule.windowPeriods !== null) {
    return `${rule.missesRequired} de los últimos ${periods(rule.windowPeriods)} sin llegar a la meta`;
  }
  return rule.missesRequired === 1
    ? 'Cada periodo sin llegar a la meta'
    : `${periods(rule.missesRequired)} seguidos sin llegar a la meta`;
}

/**
 * Qué penitencia toca. Una fija retirada ya no se elige: el cierre sortea entre las activas, y
 * se avisa (`warning`).
 */
export function describeRulePenalty(rule: Pick<PenaltyRule, 'penalty'>): {
  text: string;
  warning: boolean;
} {
  if (!rule.penalty) return { text: 'Una al azar entre las activas', warning: false };
  if (!rule.penalty.active) {
    return {
      text: `«${rule.penalty.name}» está retirada: tocará una al azar entre las activas`,
      warning: true,
    };
  }
  return { text: rule.penalty.name, warning: false };
}
