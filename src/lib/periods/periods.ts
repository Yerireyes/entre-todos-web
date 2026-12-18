import type { Client } from 'openapi-fetch';
import { ApiResponseError, toFormFailure, type FormFailure } from '../api/errors';
import type { components, paths } from '../api/schema';
import type { CatalogCategory, CatalogTask } from '../catalog/catalog';
import type { Family, FamilyMember } from '../families/families';

type Schemas = components['schemas'];
type ApiClient = Client<paths>;

export type PeriodProgress = Schemas['PeriodProgress'];
export type MemberProgress = Schemas['MemberProgress'];
export type TaskLog = Schemas['TaskLog'];
export type CreateTaskLogInput = Schemas['CreateTaskLogBody'];

export type TaskLogResult = { ok: true; log: TaskLog } | { ok: false; error: FormFailure };

const DAY_MS = 24 * 60 * 60 * 1000;

/** Progreso del periodo en curso, o `null` si la familia no existe o no eres miembro (404). */
export async function getCurrentPeriod(
  client: ApiClient,
  familyId: string,
): Promise<PeriodProgress | null> {
  const { data, response } = await client.GET('/api/v1/families/{familyId}/periods/current', {
    params: { path: { familyId } },
  });
  if (data) return data;
  if (response.status === 404 || response.status === 400) return null;
  throw new ApiResponseError(response.status);
}

/**
 * Registra una tarea hecha. Los puntos no se envían: la API copia los de la tarea y quedan
 * fijos en el registro.
 */
export async function createTaskLog(
  client: ApiClient,
  familyId: string,
  input: CreateTaskLogInput,
): Promise<TaskLogResult> {
  const { data, error, response } = await client.POST('/api/v1/families/{familyId}/task-logs', {
    params: { path: { familyId } },
    body: input,
  });
  if (data) return { ok: true, log: data };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/**
 * Errores tras los que lo que se ofrece en el formulario está desactualizado (una tarea
 * desactivada o un miembro dado de baja en otra sesión) y hay que recargar familia y catálogo.
 */
export function isStaleLogFormError(failure: FormFailure): boolean {
  return (
    failure.code === 'task_not_found' ||
    failure.code === 'task_inactive' ||
    failure.code === 'member_not_found'
  );
}

/** Miembro de la sesión dentro de la familia. */
export function myMember(family: Family): FamilyMember | undefined {
  return family.members.find((member) => member.isMe);
}

/** Un adulto o admin puede registrar lo que hizo otro miembro; un niño, solo lo suyo. */
export function canLogForOthers(family: Family): boolean {
  const me = myMember(family);
  return me !== undefined && me.active && me.role !== 'child';
}

/** Miembros por los que se puede registrar: los activos, empezando por uno mismo. */
export function loggableMembers(family: Family): FamilyMember[] {
  const active = family.members.filter((member) => member.active);
  return [...active.filter((member) => member.isMe), ...active.filter((member) => !member.isMe)];
}

export interface TaskOptionGroup {
  label: string;
  options: Array<{ value: string; label: string }>;
}

function toTaskOption(task: CatalogTask) {
  return { value: task.id, label: `${task.name} · ${task.points} pts` };
}

/**
 * Tareas que se pueden registrar (solo las activas), agrupadas por categoría en su orden y con
 * «Sin categoría» al final.
 */
export function taskOptions(
  categories: readonly CatalogCategory[],
  tasks: readonly CatalogTask[],
): TaskOptionGroup[] {
  const active = tasks.filter((task) => task.active);
  const known = new Set(categories.map((category) => category.id));
  const groups: TaskOptionGroup[] = categories.map((category) => ({
    label: category.icon ? `${category.icon} ${category.name}` : category.name,
    options: active.filter((task) => task.categoryId === category.id).map(toTaskOption),
  }));
  groups.push({
    label: 'Sin categoría',
    options: active
      .filter((task) => task.categoryId === null || !known.has(task.categoryId))
      .map(toTaskOption),
  });
  return groups.filter((group) => group.options.length > 0);
}

export interface LogDayOption {
  /** Días hacia atrás desde ahora: 0 es hoy. */
  value: string;
  label: string;
}

/**
 * Días del periodo en curso en los que se puede registrar algo: de hoy hacia atrás hasta el
 * inicio del periodo. Cada día es «ahora menos N días», así que nunca cae antes del inicio
 * (que es la medianoche del primer día en la zona de la familia).
 */
export function logDayOptions(periodStart: string, now: Date, timeZone: string): LogDayOption[] {
  const start = new Date(periodStart).getTime();
  const days = Math.max(0, Math.floor((now.getTime() - start) / DAY_MS));
  const format = new Intl.DateTimeFormat('es', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone,
  });
  return Array.from({ length: days + 1 }, (_, daysAgo) => ({
    value: String(daysAgo),
    label:
      daysAgo === 0
        ? 'Hoy'
        : daysAgo === 1
          ? 'Ayer'
          : capitalize(format.format(new Date(now.getTime() - daysAgo * DAY_MS))),
  }));
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Lee el formulario de registro. Sin «quién», es uno mismo; hoy se envía sin fecha (la API pone
 * la de ahora) y otro día, como «ahora menos N días».
 */
export function readTaskLogForm(form: FormData, now: Date): CreateTaskLogInput {
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const daysAgo = Number(text('daysAgo') || '0');
  const doneBy = text('doneByMemberId');
  const note = text('note');
  return {
    taskId: text('taskId'),
    ...(doneBy ? { doneByMemberId: doneBy } : {}),
    ...(daysAgo > 0 ? { doneAt: new Date(now.getTime() - daysAgo * DAY_MS).toISOString() } : {}),
    ...(note ? { note } : {}),
  };
}

/** Fracciones de la barra de progreso (0 a 1): lo aprobado y, a continuación, lo pendiente. */
export function progressBar(
  progress: Pick<MemberProgress, 'targetPoints' | 'earnedPoints' | 'pendingPoints'>,
): {
  earned: number;
  pending: number;
} {
  if (progress.targetPoints <= 0) return { earned: 1, pending: 0 };
  const earned = Math.min(1, progress.earnedPoints / progress.targetPoints);
  const pending = Math.min(1 - earned, progress.pendingPoints / progress.targetPoints);
  return { earned, pending };
}

/** Intervalo del periodo, p. ej. «14 – 20 de diciembre». `end` es exclusivo. */
export function formatPeriod(period: PeriodProgress['period'], timeZone: string): string {
  const start = new Date(period.start);
  const lastDay = new Date(new Date(period.end).getTime() - 1);
  return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', timeZone }).formatRange(
    start,
    lastDay,
  );
}
