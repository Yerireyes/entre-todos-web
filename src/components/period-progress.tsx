import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api/client';
import { currentPeriodQuery, familyCatalogQuery, pendingTaskLogsQuery } from '../lib/api/queries';
import type { Family, FamilyMember } from '../lib/families/families';
import {
  canLogForOthers,
  createTaskLog,
  formatPeriod,
  isStaleLogFormError,
  logDayOptions,
  loggableMembers,
  myMember,
  progressBar,
  readTaskLogForm,
  taskOptions,
  type CreateTaskLogInput,
  type MemberProgress,
  type PeriodProgress,
  type TaskLog,
} from '../lib/periods/periods';
import { canAdjustPoints } from '../lib/periods/point-adjustments';
import { canReview, isReviewer } from '../lib/periods/task-logs';
import { FormAlert, SelectField, TextField, buttonPrimary, buttonSecondary } from './form';

/** Progreso de cada miembro en el periodo en curso y el formulario para registrar una tarea. */
export function PeriodSection({ family }: { family: Family }) {
  const period = useQuery(currentPeriodQuery(family.id));
  const [logging, setLogging] = useState(false);
  const [lastLog, setLastLog] = useState<TaskLog | null>(null);

  if (period.isPending) {
    return <div className="h-48 animate-pulse rounded-3xl bg-white/70" aria-busy />;
  }
  if (period.isError || !period.data) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-ink/75 shadow-sm">
        No se pudo cargar el progreso del periodo. Inténtalo en un momento.
      </p>
    );
  }

  const progress = period.data;
  const byId = new Map(family.members.map((member) => [member.id, member]));

  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-bold">Este periodo</h2>
        <p className="text-sm text-ink/70">
          {formatPeriod(progress.period, family.timezone)} ·{' '}
          <Link
            to="/familias/$familyId/registros"
            params={{ familyId: family.id }}
            className="font-bold text-brand-700 hover:underline"
          >
            Ver registros
          </Link>
        </p>
      </div>

      <ul className="mt-4 space-y-4">
        {progress.members.map((item) => {
          const member = byId.get(item.memberId);
          return member ? (
            <ProgressRow key={item.memberId} member={member} progress={item} />
          ) : null;
        })}
      </ul>

      <AdjustmentsLink family={family} />

      {lastLog && !logging ? (
        <LoggedNotice log={lastLog} member={byId.get(lastLog.doneByMemberId)} />
      ) : null}

      {isReviewer(family) ? <PendingReviewNotice family={family} /> : null}

      <div className="mt-5">
        {logging ? (
          <TaskLogForm
            family={family}
            progress={progress}
            onDone={(log) => {
              setLogging(false);
              if (log) setLastLog(log);
            }}
          />
        ) : (
          <button
            type="button"
            className={`${buttonPrimary} w-full py-2.5`}
            onClick={() => {
              setLastLog(null);
              setLogging(true);
            }}
          >
            Registrar una tarea
          </button>
        )}
      </div>
    </section>
  );
}

/** Puntos de un miembro frente a su meta en el periodo en curso, con su barra. */
export function ProgressRow({
  member,
  progress,
}: {
  member: FamilyMember;
  progress: MemberProgress;
}) {
  // Sin meta (0) la API la da por cumplida; aquí se muestran solo los puntos, sin barra.
  const hasTarget = progress.targetPoints > 0;
  const bar = progressBar(progress);
  const color = member.color ? { backgroundColor: member.color } : {};
  return (
    <li>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <p className="min-w-0 truncate font-bold">
          {member.displayName}
          {member.isMe ? <span className="font-semibold text-ink/60"> (tú)</span> : null}
        </p>
        <p className="shrink-0 text-ink/75">
          <span className="font-bold text-ink">{progress.earnedPoints}</span>
          {hasTarget ? ` de ${progress.targetPoints} pts` : ' pts · sin meta'}
          {progress.pendingPoints > 0 ? (
            <span className="text-ink/60"> · +{progress.pendingPoints} por aprobar</span>
          ) : null}
          {hasTarget && progress.met ? (
            <span className="font-bold text-brand-700"> · ✓ Cumplida</span>
          ) : null}
        </p>
      </div>
      {hasTarget ? (
        <div
          className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-ink/10"
          role="img"
          aria-label={`${progress.earnedPoints} de ${progress.targetPoints} puntos${
            progress.pendingPoints > 0 ? `, ${progress.pendingPoints} por aprobar` : ''
          }`}
        >
          <div
            className="h-full bg-brand-500"
            style={{ width: `${bar.earned * 100}%`, ...color }}
          />
          <div
            className="h-full bg-brand-500 opacity-35"
            style={{ width: `${bar.pending * 100}%`, ...color }}
          />
        </div>
      ) : null}
    </li>
  );
}

/**
 * Enlace a los bonos y descuentos: un admin va a la lista de todos, para dar uno nuevo; los
 * demás, a los suyos («¿por qué cambiaron mis puntos?»).
 */
function AdjustmentsLink({ family }: { family: Family }) {
  const me = myMember(family);
  const admin = canAdjustPoints(family);
  return (
    <p className="mt-3 text-right text-sm">
      <Link
        to="/familias/$familyId/puntos"
        params={{ familyId: family.id }}
        search={admin || !me ? {} : { memberId: me.id }}
        className="font-bold text-brand-700 hover:underline"
      >
        {admin ? 'Bonos y descuentos →' : '¿Por qué cambiaron mis puntos?'}
      </Link>
    </p>
  );
}

/** Aviso para los adultos de que hay registros esperando su aprobación (no los propios). */
function PendingReviewNotice({ family }: { family: Family }) {
  const pending = useQuery(pendingTaskLogsQuery(family.id));
  const page = pending.data;
  if (!page) return null;
  const count = page.items.filter((log) => canReview(family, log)).length;
  if (count === 0) return null;
  const more = page.nextCursor ? '+' : '';
  return (
    <Link
      to="/familias/$familyId/registros"
      params={{ familyId: family.id }}
      search={{ status: 'pending' }}
      className="mt-5 flex items-center justify-between gap-3 rounded-xl bg-sun/15 px-3 py-2 text-sm font-semibold transition hover:bg-sun/25"
    >
      <span>
        {count === 1 && !more
          ? 'Hay 1 registro por aprobar.'
          : `Hay ${count}${more} registros por aprobar.`}
      </span>
      <span className="shrink-0 font-bold text-brand-700">Revisar →</span>
    </Link>
  );
}

function LoggedNotice({ log, member }: { log: TaskLog; member: FamilyMember | undefined }) {
  const whose = member && !member.isMe ? ` de ${member.displayName}` : '';
  return (
    <p role="status" className="mt-5 rounded-xl bg-brand-50 px-3 py-2 text-sm font-semibold">
      {log.status === 'pending'
        ? `«${log.taskName}»${whose} registrada: sus ${log.pointsAwarded} pts cuentan cuando la apruebe un adulto.`
        : `«${log.taskName}»${whose} registrada: +${log.pointsAwarded} pts.`}
    </p>
  );
}

function TaskLogForm({
  family,
  progress,
  onDone,
}: {
  family: Family;
  progress: PeriodProgress;
  onDone: (log: TaskLog | null) => void;
}) {
  const queryClient = useQueryClient();
  const catalog = useQuery(familyCatalogQuery(family.id));
  // Se fija al abrir el formulario: los días ofrecidos y la fecha enviada usan el mismo «ahora».
  const [now] = useState(() => new Date());

  const log = useMutation({
    mutationFn: (input: CreateTaskLogInput) => createTaskLog(api, family.id, input),
    onSuccess: async (result) => {
      if (result.ok) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: currentPeriodQuery(family.id).queryKey }),
          queryClient.invalidateQueries({ queryKey: ['families', 'task-logs', family.id] }),
        ]);
        onDone(result.log);
      } else if (isStaleLogFormError(result.error)) {
        await queryClient.invalidateQueries({ queryKey: ['families'] });
      }
    },
  });
  const failure = log.isError
    ? { message: 'No hay conexión con el servidor. Inténtalo de nuevo.', fieldErrors: {} }
    : log.data?.ok === false
      ? log.data.error
      : null;

  if (catalog.isPending) {
    return <div className="h-40 animate-pulse rounded-2xl bg-cream" aria-busy />;
  }
  if (catalog.isError || !catalog.data) {
    return <FormAlert>No se pudo cargar el catálogo de tareas. Inténtalo de nuevo.</FormAlert>;
  }

  const tasks = taskOptions(catalog.data.categories, catalog.data.tasks);
  if (tasks.length === 0) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-ink/75">No hay tareas activas en el catálogo de la familia.</p>
        <button type="button" className={buttonSecondary} onClick={() => onDone(null)}>
          Volver
        </button>
      </div>
    );
  }

  const forOthers = canLogForOthers(family);
  const days = logDayOptions(progress.period.start, now, family.timezone);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    log.mutate(readTaskLogForm(new FormData(event.currentTarget), now));
  }

  return (
    <form className="space-y-3 rounded-2xl bg-cream p-4" onSubmit={submit} noValidate>
      <h3 className="font-bold">Registrar una tarea</h3>
      {failure ? <FormAlert>{failure.message}</FormAlert> : null}
      <SelectField
        label="Tarea"
        name="taskId"
        options={tasks}
        autoFocus
        error={failure?.fieldErrors.taskId}
      />
      <div className={`grid gap-3 ${forOthers ? 'grid-cols-2' : ''}`}>
        {forOthers ? (
          <SelectField
            label="Quién la hizo"
            name="doneByMemberId"
            options={loggableMembers(family).map((member) => ({
              value: member.isMe ? '' : member.id,
              label: member.isMe ? `${member.displayName} (yo)` : member.displayName,
            }))}
            error={failure?.fieldErrors.doneByMemberId}
          />
        ) : null}
        <SelectField
          label="Cuándo"
          name="daysAgo"
          options={days}
          error={failure?.fieldErrors.doneAt}
        />
      </div>
      <TextField
        label="Nota (opcional)"
        name="note"
        maxLength={280}
        error={failure?.fieldErrors.note}
      />
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonSecondary} onClick={() => onDone(null)}>
          Cancelar
        </button>
        <button type="submit" className={buttonPrimary} disabled={log.isPending}>
          {log.isPending ? 'Registrando…' : 'Registrar'}
        </button>
      </div>
    </form>
  );
}
