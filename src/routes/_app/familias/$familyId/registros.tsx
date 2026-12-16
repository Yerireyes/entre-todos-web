import { useInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { FormAlert, SelectField, buttonSecondary } from '../../../../components/form';
import { TaskLogItem } from '../../../../components/task-log-list';
import { familyQuery, taskLogsQuery } from '../../../../lib/api/queries';
import {
  STATUS_LABELS,
  TASK_LOG_STATUSES,
  isReviewer,
  readTaskLogFilters,
  type TaskLogFilters,
} from '../../../../lib/periods/task-logs';

/** Historial de registros de la familia, con filtros en la URL (`?status=pending&memberId=…`). */
export const Route = createFileRoute('/_app/familias/$familyId/registros')({
  validateSearch: (search): TaskLogFilters => readTaskLogFilters(search),
  component: TaskLogsPage,
});

function TaskLogsPage() {
  const { familyId } = Route.useParams();
  const filters = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { data: family } = useSuspenseQuery(familyQuery(familyId));
  const logs = useInfiniteQuery(taskLogsQuery(familyId, filters));
  // Aviso de una revisión que llegó tarde (otro adulto se adelantó); el registro ya no está.
  const [notice, setNotice] = useState<string | null>(null);
  // `route.tsx` ya descartó el caso null; si la caché se vacía al salir, no se pinta nada.
  if (!family) return null;

  function setFilter(changes: TaskLogFilters) {
    setNotice(null);
    void navigate({
      search: (current) => readTaskLogFilters({ ...current, ...changes }),
      replace: true,
    });
  }

  const items = logs.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-brand-700 px-6 py-10 text-white sm:px-10">
        <Link
          to="/familias/$familyId"
          params={{ familyId }}
          className="text-sm font-bold text-brand-100 hover:underline"
        >
          ← {family.name}
        </Link>
        <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">Registros</h1>
        <p className="mt-3 max-w-xl text-sm text-brand-100">
          Las tareas que se han hecho, de la más reciente a la más antigua.
        </p>
      </section>

      <div className="grid gap-3 rounded-2xl bg-white p-4 shadow-sm sm:grid-cols-2">
        <SelectField
          label="Quién"
          name="memberId"
          value={filters.memberId ?? ''}
          onChange={(event) => setFilter({ memberId: event.target.value || undefined })}
          options={[
            { value: '', label: 'Todos' },
            ...family.members.map((member) => ({
              value: member.id,
              label: member.isMe ? `${member.displayName} (tú)` : member.displayName,
            })),
          ]}
        />
        <SelectField
          label="Estado"
          name="status"
          value={filters.status ?? ''}
          onChange={(event) =>
            setFilter({ status: readTaskLogFilters({ status: event.target.value }).status })
          }
          options={[
            { value: '', label: 'Todos' },
            ...TASK_LOG_STATUSES.map((status) => ({ value: status, label: STATUS_LABELS[status] })),
          ]}
        />
      </div>

      {filters.status === 'pending' && isReviewer(family) ? (
        <p className="rounded-2xl bg-sun/15 px-4 py-3 text-sm">
          Revisa antes de que cierre el periodo: lo que se apruebe después ya no cambia su
          resultado.
        </p>
      ) : null}

      {notice ? <FormAlert>{notice}</FormAlert> : null}

      {logs.isPending ? (
        <div className="h-48 animate-pulse rounded-2xl bg-white/70" aria-busy />
      ) : logs.isError ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-ink/75 shadow-sm">
          No se pudieron cargar los registros. Inténtalo en un momento.
        </p>
      ) : items.length === 0 ? (
        <p className="py-10 text-center text-ink/70">
          {filters.status || filters.memberId
            ? 'No hay registros con estos filtros.'
            : 'Todavía no se ha registrado ninguna tarea.'}
        </p>
      ) : (
        <div className="rounded-2xl bg-white px-5 shadow-sm">
          <ul className="divide-y divide-ink/5">
            {items.map((log) => (
              <TaskLogItem key={log.id} family={family} log={log} onStale={setNotice} />
            ))}
          </ul>
          {logs.hasNextPage ? (
            <div className="border-t border-ink/5 py-3 text-center">
              <button
                type="button"
                className={buttonSecondary}
                disabled={logs.isFetchingNextPage}
                onClick={() => void logs.fetchNextPage()}
              >
                {logs.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
