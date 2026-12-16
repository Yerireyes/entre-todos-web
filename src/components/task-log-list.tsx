import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api/client';
import type { Family } from '../lib/families/families';
import type { TaskLog } from '../lib/periods/periods';
import {
  STATUS_LABELS,
  canReview,
  formatLogDate,
  isStaleReviewError,
  logAuthors,
  reviewTaskLog,
  type ReviewDecision,
} from '../lib/periods/task-logs';
import { FormAlert } from './form';

const STATUS_STYLES: Record<TaskLog['status'], string> = {
  pending: 'bg-sun/20 text-ink',
  approved: 'bg-brand-50 text-brand-700',
  rejected: 'bg-coral/10 text-coral',
};

const reviewButton = 'rounded-lg px-3 py-1.5 text-sm font-bold transition disabled:opacity-60';

/**
 * Un registro del historial y, si el usuario puede, los botones para aprobarlo o rechazarlo.
 * Si otro adulto se adelantó, la lista se recarga y este registro puede desaparecer de ella:
 * el mensaje se entrega a `onStale` para que lo muestre la página.
 */
export function TaskLogItem({
  family,
  log,
  onStale,
}: {
  family: Family;
  log: TaskLog;
  onStale: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const review = useMutation({
    mutationFn: (status: ReviewDecision) => reviewTaskLog(api, family.id, log.id, status),
    onSuccess: async (result) => {
      // Aprobado o no, cambian la lista, los pendientes y el progreso del periodo.
      const stale = !result.ok && isStaleReviewError(result.error);
      if (stale) onStale(result.error.message);
      if (result.ok || stale) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['families', 'task-logs', family.id] }),
          queryClient.invalidateQueries({ queryKey: ['families', 'period', family.id] }),
        ]);
      }
    },
  });
  const failure = review.isError
    ? 'No hay conexión con el servidor. Inténtalo de nuevo.'
    : review.data?.ok === false
      ? review.data.error.message
      : null;

  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{log.taskName}</p>
          <p className="text-sm text-ink/70">{logAuthors(log, family.members)}</p>
          {log.note ? <p className="mt-0.5 text-sm italic text-ink/70">«{log.note}»</p> : null}
          <p className="mt-0.5 text-xs text-ink/60">{formatLogDate(log.doneAt, family.timezone)}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-sm font-bold text-brand-700">
            {log.pointsAwarded} pts
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_STYLES[log.status]}`}
          >
            {STATUS_LABELS[log.status]}
          </span>
        </div>
      </div>
      {canReview(family, log) ? (
        <div className="mt-2 flex justify-end gap-2">
          <button
            type="button"
            className={`${reviewButton} text-coral hover:bg-coral/10`}
            disabled={review.isPending}
            onClick={() => review.mutate('rejected')}
          >
            Rechazar
          </button>
          <button
            type="button"
            className={`${reviewButton} bg-brand-700 text-white hover:bg-brand-900`}
            disabled={review.isPending}
            onClick={() => review.mutate('approved')}
          >
            Aprobar
          </button>
        </div>
      ) : null}
      {failure ? (
        <div className="mt-2">
          <FormAlert>{failure}</FormAlert>
        </div>
      ) : null}
    </li>
  );
}
