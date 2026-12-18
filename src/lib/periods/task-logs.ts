import type { Client } from 'openapi-fetch';
import { ApiResponseError, toFormFailure, type FormFailure } from '../api/errors';
import type { components, paths } from '../api/schema';
import type { Family, FamilyMember } from '../families/families';
import type { TaskLog } from './periods';

type Schemas = components['schemas'];
type ApiClient = Client<paths>;

export type TaskLogPage = Schemas['TaskLogPage'];
export type TaskLogStatus = TaskLog['status'];
export type ReviewDecision = Schemas['ReviewTaskLogBody']['status'];

export type ReviewResult = { ok: true; log: TaskLog } | { ok: false; error: FormFailure };

/** Filtros del historial; sin ninguno, todos los registros de la familia. */
export interface TaskLogFilters {
  status?: TaskLogStatus | undefined;
  /** Lo que hizo ese miembro. */
  memberId?: string | undefined;
}

export const TASK_LOG_STATUSES: readonly TaskLogStatus[] = ['pending', 'approved', 'rejected'];

export const STATUS_LABELS: Record<TaskLogStatus, string> = {
  pending: 'Por aprobar',
  approved: 'Aprobado',
  rejected: 'Rechazado',
};

/**
 * Una página del historial, del más reciente al más antiguo. Para la siguiente se pasa el
 * `nextCursor` recibido tal cual (es opaco); `null` significa que no hay más.
 */
export async function listTaskLogs(
  client: ApiClient,
  familyId: string,
  filters: TaskLogFilters,
  cursor?: string,
  limit?: number,
): Promise<TaskLogPage> {
  const query = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.memberId ? { memberId: filters.memberId } : {}),
    ...(cursor ? { cursor } : {}),
    ...(limit ? { limit } : {}),
  };
  const { data, response } = await client.GET('/api/v1/families/{familyId}/task-logs', {
    params: { path: { familyId }, query },
  });
  if (!data) throw new ApiResponseError(response.status);
  return data;
}

/** Aprueba o rechaza un registro pendiente. */
export async function reviewTaskLog(
  client: ApiClient,
  familyId: string,
  logId: string,
  status: ReviewDecision,
): Promise<ReviewResult> {
  const { data, error, response } = await client.POST(
    '/api/v1/families/{familyId}/task-logs/{logId}/review',
    { params: { path: { familyId, logId } }, body: { status } },
  );
  if (data) return { ok: true, log: data };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/**
 * Errores tras los que la lista está desactualizada: otro adulto se adelantó o el registro
 * ya no existe. Se recarga la lista y el mensaje de la API explica qué pasó.
 */
export function isStaleReviewError(failure: FormFailure): boolean {
  return failure.code === 'task_log_already_reviewed' || failure.code === 'task_log_not_found';
}

/** Si el usuario revisa registros: los adultos y admins activos. */
export function isReviewer(family: Family): boolean {
  const me = family.members.find((member) => member.isMe);
  return me !== undefined && me.active && me.role !== 'child';
}

/** Si el usuario puede aprobar o rechazar este registro: pendiente y no hecho por él. */
export function canReview(
  family: Family,
  log: Pick<TaskLog, 'status' | 'doneByMemberId'>,
): boolean {
  if (log.status !== 'pending' || !isReviewer(family)) return false;
  const me = family.members.find((member) => member.isMe);
  return me?.id !== log.doneByMemberId;
}

/** Lee los filtros de la URL, descartando valores que la API no acepta. */
export function readTaskLogFilters(search: Record<string, unknown>): TaskLogFilters {
  const status = TASK_LOG_STATUSES.find((value) => value === search.status);
  const memberId =
    typeof search.memberId === 'string' && search.memberId ? search.memberId : undefined;
  return {
    ...(status ? { status } : {}),
    ...(memberId ? { memberId } : {}),
  };
}

/**
 * Texto de quién hizo la tarea y, si fue otro, quién la registró: «Mateo · registró Ana».
 * Un miembro que ya no está en la familia se muestra como «Alguien».
 */
export function logAuthors(
  log: Pick<TaskLog, 'doneByMemberId' | 'loggedByMemberId'>,
  members: readonly FamilyMember[],
): string {
  const name = (id: string) => {
    const member = members.find((item) => item.id === id);
    if (!member) return 'Alguien';
    return member.isMe ? `${member.displayName} (tú)` : member.displayName;
  };
  const doneBy = name(log.doneByMemberId);
  return log.loggedByMemberId === log.doneByMemberId
    ? doneBy
    : `${doneBy} · registró ${name(log.loggedByMemberId)}`;
}

/** Fecha de un registro en la zona de la familia, p. ej. «mar, 15 dic, 20:14». */
export function formatLogDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('es', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso));
}
