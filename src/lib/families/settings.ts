import type { Client } from 'openapi-fetch';
import { toFormFailure, type FormFailure } from '../api/errors';
import type { components, paths } from '../api/schema';
import { PERIOD_LABELS, WEEKDAY_LABELS, type Family, type PeriodType } from './families';

type Schemas = components['schemas'];
type ApiClient = Client<paths>;

export type UpdateFamilyInput = Schemas['UpdateFamilyBody'];
export type PendingPeriodChange = Schemas['PendingPeriodChange'];
export type FamilySettings = Schemas['FamilySettings'];

export type UpdateFamilyResult = { ok: true; family: Family } | { ok: false; error: FormFailure };
export type CancelChangeResult = { ok: true } | { ok: false; error: FormFailure };

/** Largo del nombre de la familia, el mismo que valida la API. */
export const FAMILY_NAME_MIN = 2;
export const FAMILY_NAME_MAX = 60;

/** Periodos que se pueden elegir al editar: la API ya no acepta `monthly`. */
export const EDITABLE_PERIOD_TYPES = ['weekly', 'biweekly'] as const satisfies PeriodType[];

/** Ajustes que se guardan como casillas, con el texto que las explica. */
export const SETTING_LABELS: Record<keyof FamilySettings, string> = {
  childLogsRequireApproval: 'Las tareas que registran los menores necesitan aprobación',
  adultsCanManageCatalog: 'Los adultos también pueden editar el catálogo de tareas',
};
const SETTING_KEYS = Object.keys(SETTING_LABELS) as Array<keyof FamilySettings>;

/** Campos que no cambian al momento, sino desde el próximo periodo. */
export interface PeriodConfig {
  timezone: string;
  weekStartsOn: number;
  periodType: PeriodType;
  targetPoints: number | null;
}

/**
 * Cambia los datos de la familia (solo admins). El nombre y los ajustes valen al momento; la
 * zona horaria, el día de inicio, el periodo y la meta quedan en `pendingChange`.
 */
export async function updateFamily(
  client: ApiClient,
  familyId: string,
  changes: UpdateFamilyInput,
): Promise<UpdateFamilyResult> {
  const { data, error, response } = await client.PATCH('/api/v1/families/{familyId}', {
    params: { path: { familyId } },
    body: changes,
  });
  if (data) return { ok: true, family: data };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/** Anula todo lo programado para el próximo periodo (204 también si no había nada). */
export async function cancelPendingChange(
  client: ApiClient,
  familyId: string,
): Promise<CancelChangeResult> {
  const { error, response } = await client.DELETE('/api/v1/families/{familyId}/pending-change', {
    params: { path: { familyId } },
  });
  if (response.ok) return { ok: true };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/** Configuración del periodo que regirá desde el próximo: la vigente con lo programado encima. */
export function scheduledPeriod(family: Family): PeriodConfig {
  const pending = family.pendingChange;
  return {
    timezone: pending?.timezone ?? family.timezone,
    weekStartsOn: pending?.weekStartsOn ?? family.weekStartsOn,
    periodType: pending?.periodType ?? family.periodType,
    targetPoints:
      pending && 'targetPoints' in pending ? (pending.targetPoints ?? null) : family.targetPoints,
  };
}

/**
 * Compara el formulario con la familia y devuelve solo lo que cambió (la API exige al menos un
 * campo). Los campos de periodo se comparan con lo que ya está programado: así, volver al valor
 * vigente envía ese valor y la API lo quita del cambio pendiente.
 */
export function familyChanges(family: Family, form: FormData): UpdateFamilyInput {
  const changes: UpdateFamilyInput = {};

  const name = String(form.get('name') ?? family.name).trim();
  if (name !== family.name) changes.name = name;

  const settings: NonNullable<UpdateFamilyInput['settings']> = {};
  for (const key of SETTING_KEYS) {
    // Una casilla sin marcar no viaja en el formulario: su ausencia es `false`.
    const checked = form.get(key) !== null;
    if (checked !== family.settings[key]) settings[key] = checked;
  }
  if (Object.keys(settings).length > 0) changes.settings = settings;

  const scheduled = scheduledPeriod(family);

  const timezone = String(form.get('timezone') ?? scheduled.timezone);
  if (timezone !== scheduled.timezone) changes.timezone = timezone;

  const weekStartsOn = Number(form.get('weekStartsOn') ?? scheduled.weekStartsOn);
  if (weekStartsOn !== scheduled.weekStartsOn) changes.weekStartsOn = weekStartsOn;

  const periodType = String(form.get('periodType') ?? scheduled.periodType);
  if (periodType !== scheduled.periodType && periodType !== 'monthly') {
    changes.periodType = periodType as UpdateFamilyInput['periodType'];
  }

  const target = String(form.get('targetPoints') ?? scheduled.targetPoints ?? '').trim();
  const targetPoints = target === '' ? null : Number(target);
  if (targetPoints !== scheduled.targetPoints) changes.targetPoints = targetPoints;

  return changes;
}

/** Si el formulario no cambia nada: la API rechaza un cuerpo vacío. */
export function isEmptyChange(changes: UpdateFamilyInput): boolean {
  return Object.keys(changes).length === 0;
}

/** Frases que explican el cambio programado («La meta pasará a 120 puntos»). */
export function describePendingChange(change: PendingPeriodChange): string[] {
  const lines: string[] = [];
  if ('targetPoints' in change) {
    const points = change.targetPoints ?? null;
    lines.push(
      points === null
        ? 'Ya no habrá meta común: cada uno tendrá la suya.'
        : `La meta común pasará a ${points} puntos.`,
    );
  }
  if (change.periodType) {
    lines.push(`El periodo pasará a ser ${PERIOD_LABELS[change.periodType].toLowerCase()}.`);
  }
  if (change.weekStartsOn !== undefined) {
    lines.push(`La semana empezará el ${WEEKDAY_LABELS[change.weekStartsOn]?.toLowerCase()}.`);
  }
  if (change.timezone) lines.push(`La zona horaria pasará a ${change.timezone}.`);
  return lines;
}

/** Cuándo empieza a valer el cambio, en la zona de la familia («lunes 21 de diciembre»). */
export function formatEffectiveFrom(effectiveFrom: string, timeZone: string): string {
  return new Intl.DateTimeFormat('es', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(new Date(effectiveFrom));
}
