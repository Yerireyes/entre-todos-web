import type { Client } from 'openapi-fetch';
import { ApiResponseError, toFormFailure, type FormFailure } from '../api/errors';
import type { components, paths } from '../api/schema';
import type { Family, FamilyMember } from '../families/families';
import { formatPeriod, myMember } from './periods';

type Schemas = components['schemas'];
type ApiClient = Client<paths>;

export type PenaltyAssignment = Schemas['PenaltyAssignment'];
export type PenaltyAssignmentPage = Schemas['PenaltyAssignmentPage'];
export type PenaltyStatus = PenaltyAssignment['status'];
export type ResolvePenaltyInput = Schemas['ResolvePenaltyBody'];
export type PenaltyResolution = ResolvePenaltyInput['resolution'];

export type ResolvePenaltyResult =
  { ok: true; assignment: PenaltyAssignment } | { ok: false; error: FormFailure };

/** Filtros del listado; sin ninguno, todas las penitencias de la familia. */
export interface PenaltyFilters {
  status?: PenaltyStatus | undefined;
  /** Las asignadas a ese miembro. */
  memberId?: string | undefined;
}

/** Largo máximo de la nota al resolver, el mismo que valida la API. */
export const PENALTY_NOTE_MAX = 280;

export const PENALTY_STATUSES: readonly PenaltyStatus[] = ['pending', 'done', 'forgiven'];

export const PENALTY_STATUS_LABELS: Record<PenaltyStatus, string> = {
  pending: 'Por cumplir',
  done: 'Cumplida',
  forgiven: 'Perdonada',
};

/**
 * Una página de penitencias, de la más reciente a la más antigua. Para la siguiente se pasa el
 * `nextCursor` recibido tal cual (es opaco); `null` significa que no hay más.
 */
export async function listPenalties(
  client: ApiClient,
  familyId: string,
  filters: PenaltyFilters,
  cursor?: string,
  limit?: number,
): Promise<PenaltyAssignmentPage> {
  const query = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.memberId ? { memberId: filters.memberId } : {}),
    ...(cursor ? { cursor } : {}),
    ...(limit ? { limit } : {}),
  };
  const { data, response } = await client.GET('/api/v1/families/{familyId}/penalty-assignments', {
    params: { path: { familyId }, query },
  });
  if (!data) throw new ApiResponseError(response.status);
  return data;
}

/** Da una penitencia pendiente por cumplida o la perdona, con una nota opcional. */
export async function resolvePenalty(
  client: ApiClient,
  familyId: string,
  assignmentId: string,
  input: ResolvePenaltyInput,
): Promise<ResolvePenaltyResult> {
  const { data, error, response } = await client.POST(
    '/api/v1/families/{familyId}/penalty-assignments/{assignmentId}/resolve',
    { params: { path: { familyId, assignmentId } }, body: input },
  );
  if (data) return { ok: true, assignment: data };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/**
 * Errores tras los que la lista está desactualizada: otro adulto se adelantó o la penitencia ya
 * no existe. Se recarga la lista y el mensaje de la API explica qué pasó.
 */
export function isStalePenaltyError(failure: FormFailure): boolean {
  return (
    failure.code === 'penalty_already_resolved' || failure.code === 'penalty_assignment_not_found'
  );
}

/**
 * Si el usuario puede resolver esta penitencia: un adulto o admin activo, si está pendiente y no
 * es suya (nadie resuelve las propias, tampoco un admin).
 */
export function canResolve(
  family: Family,
  assignment: Pick<PenaltyAssignment, 'status' | 'memberId'>,
): boolean {
  const me = myMember(family);
  return (
    me !== undefined &&
    me.active &&
    me.role !== 'child' &&
    assignment.status === 'pending' &&
    assignment.memberId !== me.id
  );
}

/** Si además puede perdonarla: solo un admin. A un adulto se le ofrece solo «Cumplida». */
export function canForgive(
  family: Family,
  assignment: Pick<PenaltyAssignment, 'status' | 'memberId'>,
): boolean {
  return canResolve(family, assignment) && myMember(family)?.role === 'admin';
}

/** Lee los filtros de la URL, descartando valores que la API no acepta. */
export function readPenaltyFilters(search: Record<string, unknown>): PenaltyFilters {
  const status = PENALTY_STATUSES.find((value) => value === search.status);
  const memberId =
    typeof search.memberId === 'string' && search.memberId ? search.memberId : undefined;
  return {
    ...(status ? { status } : {}),
    ...(memberId ? { memberId } : {}),
  };
}

/** Lee la nota del formulario de resolver; vacía no se envía. */
export function readResolveInput(resolution: PenaltyResolution, note: string): ResolvePenaltyInput {
  const text = note.trim();
  return { resolution, ...(text ? { note: text } : {}) };
}

/**
 * De dónde viene la penitencia: «Por: Dos periodos seguidos sin llegar a la meta · 7–13 de
 * diciembre». La regla y el periodo pueden faltar; sin ninguno de los dos, `null`.
 */
export function penaltyOrigin(
  assignment: Pick<PenaltyAssignment, 'ruleName' | 'period'>,
  timeZone: string,
): string | null {
  const parts = [
    assignment.ruleName,
    assignment.period ? formatPeriod(assignment.period, timeZone) : null,
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? `Por: ${parts.join(' · ')}` : null;
}

/** Nombre de un miembro para mostrar; uno que ya no está en la familia es «Alguien». */
export function memberName(memberId: string | null, members: readonly FamilyMember[]): string {
  const member = members.find((item) => item.id === memberId);
  if (!member) return 'Alguien';
  return member.isMe ? `${member.displayName} (tú)` : member.displayName;
}
