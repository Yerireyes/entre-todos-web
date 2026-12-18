import type { Client } from 'openapi-fetch';
import { ApiResponseError, toFormFailure, type FormFailure } from '../api/errors';
import type { components, paths } from '../api/schema';

type Schemas = components['schemas'];

export type Family = Schemas['Family'];
export type FamilyMember = Schemas['FamilyMember'];
export type FamilySummary = Schemas['FamilySummary'];
export type CreateFamilyInput = Schemas['CreateFamilyBody'];
export type PeriodType = Family['periodType'];
export type MemberRole = FamilyMember['role'];

export type CreateMemberInput = Schemas['CreateMemberBody'];
export type UpdateMemberInput = Schemas['UpdateMemberBody'];

export type CreateFamilyResult = { ok: true; family: Family } | { ok: false; error: FormFailure };
export type MemberResult = { ok: true; member: FamilyMember } | { ok: false; error: FormFailure };

type ApiClient = Client<paths>;

/** Familias en las que el usuario es miembro activo (vacía si aún no tiene ninguna). */
export async function listMyFamilies(client: ApiClient): Promise<FamilySummary[]> {
  const { data, response } = await client.GET('/api/v1/families/mine');
  if (!data) throw new ApiResponseError(response.status);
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
  throw new ApiResponseError(response.status);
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

/** Si el usuario administra la familia: solo entonces se ofrecen las acciones de gestión. */
export function isFamilyAdmin(family: Family): boolean {
  return family.members.some((member) => member.isMe && member.role === 'admin');
}

/** Da de alta un miembro sin cuenta (p. ej. un niño). Solo para admins de la familia. */
export async function addMember(
  client: ApiClient,
  familyId: string,
  input: CreateMemberInput,
): Promise<MemberResult> {
  const { data, error, response } = await client.POST('/api/v1/families/{familyId}/members', {
    params: { path: { familyId } },
    body: input,
  });
  if (data) return { ok: true, member: data };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/** Cambia solo lo que se envía; `active: false` da de baja al miembro sin borrar su historial. */
export async function updateMember(
  client: ApiClient,
  familyId: string,
  memberId: string,
  changes: UpdateMemberInput,
): Promise<MemberResult> {
  const { data, error, response } = await client.PATCH(
    '/api/v1/families/{familyId}/members/{memberId}',
    { params: { path: { familyId, memberId } }, body: changes },
  );
  if (data) return { ok: true, member: data };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/**
 * Largo del nombre de una persona, el mismo que valida la API: el de un miembro y el de la
 * cuenta, que se copia como nombre del fundador al crear una familia. Sin contar los espacios
 * de los extremos, que se recortan.
 */
export const PERSON_NAME_MIN = 2;
export const PERSON_NAME_MAX = 40;
export const PERSON_NAME_HINT = `De ${PERSON_NAME_MIN} a ${PERSON_NAME_MAX} caracteres.`;

/** Lee el formulario de alta de un miembro; lo que se deja vacío lo decide la API. */
export function readNewMemberForm(form: FormData): CreateMemberInput {
  const capacity = String(form.get('capacityPercent') ?? '').trim();
  return {
    displayName: String(form.get('displayName') ?? '').trim(),
    role: String(form.get('role') ?? 'adult') as CreateMemberInput['role'],
    // Sin capacidad, la API pone 100 a un adulto y 40 a un niño.
    ...(capacity === '' ? {} : { capacityPercent: Number(capacity) }),
    targetPoints: null,
  };
}

/**
 * Compara el formulario de edición con el miembro y devuelve solo los campos que cambiaron
 * (la API exige al menos uno). Un objeto vacío significa que no hay nada que guardar.
 */
export function memberChanges(member: FamilyMember, form: FormData): UpdateMemberInput {
  const changes: UpdateMemberInput = {};
  const displayName = String(form.get('displayName') ?? member.displayName).trim();
  if (displayName !== member.displayName) changes.displayName = displayName;

  const role = String(form.get('role') ?? member.role) as MemberRole;
  if (role !== member.role) changes.role = role;

  const capacity = String(form.get('capacityPercent') ?? member.capacityPercent).trim();
  if (Number(capacity) !== member.capacityPercent) changes.capacityPercent = Number(capacity);

  const target = String(form.get('targetPoints') ?? member.targetPoints ?? '').trim();
  const targetPoints = target === '' ? null : Number(target);
  if (targetPoints !== member.targetPoints) changes.targetPoints = targetPoints;

  // Sin campo no se toca el color; vacío es «sin color» (`null`).
  const color = form.get('color');
  if (typeof color === 'string') {
    const next = color === '' ? null : color;
    if (next?.toLowerCase() !== member.color?.toLowerCase()) changes.color = next;
  }
  return changes;
}

/** Roles que se pueden asignar a un miembro: admin solo si tiene cuenta en la app. */
export function assignableRoles(member: Pick<FamilyMember, 'hasAccount'>): MemberRole[] {
  return member.hasAccount ? ['admin', 'adult', 'child'] : ['adult', 'child'];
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
