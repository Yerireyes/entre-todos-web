import type { Client } from 'openapi-fetch';
import { toFormFailure, type FormFailure } from '../api/errors';
import type { components, paths } from '../api/schema';

type Schemas = components['schemas'];

export type Family = Schemas['Family'];
export type FamilyMember = Schemas['FamilyMember'];
export type FamilySummary = Schemas['FamilySummary'];
export type CreateFamilyInput = Schemas['CreateFamilyBody'];
export type PeriodType = Family['periodType'];
export type MemberRole = FamilyMember['role'];

export type CreateFamilyResult = { ok: true; family: Family } | { ok: false; error: FormFailure };

type ApiClient = Client<paths>;

/** Familias en las que el usuario es miembro activo (vacía si aún no tiene ninguna). */
export async function listMyFamilies(client: ApiClient): Promise<FamilySummary[]> {
  const { data, response } = await client.GET('/api/v1/families/mine');
  if (!data) throw new Error(`API respondió ${response.status}`);
  return data;
}

/**
 * Una familia con sus miembros, o `null` si no existe o el usuario no es miembro: la API no
 * distingue los dos casos (404), y un id que no es UUID (400) tampoco puede ser una familia.
 */
export async function getFamily(client: ApiClient, familyId: string): Promise<Family | null> {
  const { data, response } = await client.GET('/api/v1/families/{familyId}', {
    params: { path: { familyId } },
  });
  if (data) return data;
  if (response.status === 404 || response.status === 400) return null;
  throw new Error(`API respondió ${response.status}`);
}

/** Crea la familia; quien la crea queda como su primer miembro, con rol admin. */
export async function createFamily(
  client: ApiClient,
  input: CreateFamilyInput,
): Promise<CreateFamilyResult> {
  const { data, error, response } = await client.POST('/api/v1/families', { body: input });
  if (data) return { ok: true, family: data };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/**
 * Lee el formulario de alta. No valida: las reglas (longitud del nombre, zona horaria IANA,
 * rangos) son de la API, y sus errores se muestran junto a cada campo.
 */
export function readCreateFamilyForm(form: FormData): CreateFamilyInput {
  const targetPoints = String(form.get('targetPoints') ?? '').trim();
  return {
    name: String(form.get('name') ?? '').trim(),
    timezone: String(form.get('timezone') ?? ''),
    weekStartsOn: Number(form.get('weekStartsOn') ?? 1),
    periodType: String(form.get('periodType') ?? 'weekly') as PeriodType,
    targetPoints: targetPoints === '' ? null : Number(targetPoints),
  };
}

export const PERIOD_LABELS: Record<PeriodType, string> = {
  weekly: 'Semanal',
  biweekly: 'Quincenal',
  monthly: 'Mensual',
};

/** Índice = `weekStartsOn` de la API (0 = domingo, como `Date.getDay()`). */
export const WEEKDAY_LABELS = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

export const ROLE_LABELS: Record<MemberRole, string> = {
  admin: 'Administra',
  adult: 'Adulto',
  child: 'Menor',
};

/** Zona horaria del navegador; la familia la usa para decidir cuándo empieza cada periodo. */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * Zonas IANA que conoce el navegador, con la elegida siempre incluida (algunos motores no
 * listan alias como `UTC`, que la API sí acepta).
 */
export function timeZoneOptions(selected: string): string[] {
  const known =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return known.includes(selected) ? known : [selected, ...known];
}
