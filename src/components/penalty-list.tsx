import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api/client';
import type { Family } from '../lib/families/families';
import {
  PENALTY_NOTE_MAX,
  PENALTY_STATUS_LABELS,
  canForgive,
  canResolve,
  isStalePenaltyError,
  memberName,
  penaltyOrigin,
  readResolveInput,
  resolvePenalty,
  type PenaltyAssignment,
  type PenaltyResolution,
} from '../lib/periods/penalties';
import { formatLogDate } from '../lib/periods/task-logs';
import { FormAlert, TextField, buttonSecondary } from './form';

const STATUS_STYLES: Record<PenaltyAssignment['status'], string> = {
  pending: 'bg-sun/20 text-ink',
  done: 'bg-brand-50 text-brand-700',
  forgiven: 'bg-ink/5 text-ink/70',
};

const RESOLUTION_LABELS: Record<PenaltyResolution, string> = {
  done: 'Dar por cumplida',
  forgiven: 'Perdonar',
};

const actionButton = 'rounded-lg px-3 py-1.5 text-sm font-bold transition disabled:opacity-60';

/**
 * Una penitencia y, si el usuario puede, los botones para darla por cumplida o perdonarla, con
 * una nota opcional. Si otro adulto se adelantó, la lista se recarga: el mensaje se entrega a
 * `onStale` para que lo muestre la página.
 */
export function PenaltyItem({
  family,
  assignment,
  onStale,
}: {
  family: Family;
  assignment: PenaltyAssignment;
  onStale: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  // Resolución elegida, a falta de confirmar con la nota.
  const [choice, setChoice] = useState<PenaltyResolution | null>(null);
  const resolve = useMutation({
    mutationFn: (input: ReturnType<typeof readResolveInput>) =>
      resolvePenalty(api, family.id, assignment.id, input),
    onSuccess: async (result) => {
      const stale = !result.ok && isStalePenaltyError(result.error);
      if (stale) onStale(result.error.message);
      if (result.ok || stale) {
        setChoice(null);
        await queryClient.invalidateQueries({ queryKey: ['families', 'penalties', family.id] });
      }
    },
  });
  // Si la lista estaba desactualizada, el mensaje ya lo muestra la página.
  const failure = resolve.isError
    ? 'No hay conexión con el servidor. Inténtalo de nuevo.'
    : resolve.data?.ok === false && !isStalePenaltyError(resolve.data.error)
      ? resolve.data.error.message
      : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!choice) return;
    const note = String(new FormData(event.currentTarget).get('note') ?? '');
    resolve.mutate(readResolveInput(choice, note));
  }

  const origin = penaltyOrigin(assignment, family.timezone);

  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{assignment.penalty.name}</p>
          {assignment.penalty.description ? (
            <p className="text-sm text-ink/70">{assignment.penalty.description}</p>
          ) : null}
          <p className="mt-0.5 text-sm font-semibold text-ink/80">
            {memberName(assignment.memberId, family.members)}
          </p>
          {origin ? <p className="mt-0.5 text-xs text-ink/60">{origin}</p> : null}
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_STYLES[assignment.status]}`}
        >
          {PENALTY_STATUS_LABELS[assignment.status]}
        </span>
      </div>

      {assignment.status !== 'pending' ? (
        <div className="mt-1.5 rounded-xl bg-cream px-3 py-2 text-sm">
          <p className="text-ink/70">
            {assignment.status === 'done' ? 'Dada por cumplida' : 'Perdonada'} por{' '}
            {memberName(assignment.resolvedByMemberId, family.members)}
            {assignment.resolvedAt
              ? ` · ${formatLogDate(assignment.resolvedAt, family.timezone)}`
              : ''}
          </p>
          {assignment.note ? (
            <p className="mt-0.5 italic text-ink/70">«{assignment.note}»</p>
          ) : null}
        </div>
      ) : null}

      {canResolve(family, assignment) ? (
        choice ? (
          <form onSubmit={submit} className="mt-2 space-y-2 rounded-xl bg-cream p-3">
            <TextField
              label="Nota (opcional)"
              name="note"
              maxLength={PENALTY_NOTE_MAX}
              placeholder={
                choice === 'done' ? 'P. ej. «Lo hizo sin protestar»' : 'P. ej. «Estuvo enfermo»'
              }
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className={buttonSecondary}
                disabled={resolve.isPending}
                onClick={() => setChoice(null)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className={`${actionButton} bg-brand-700 text-white hover:bg-brand-900`}
                disabled={resolve.isPending}
              >
                {resolve.isPending ? 'Guardando…' : RESOLUTION_LABELS[choice]}
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-2 flex justify-end gap-2">
            {canForgive(family, assignment) ? (
              <button
                type="button"
                className={`${actionButton} text-ink/70 hover:bg-ink/5`}
                onClick={() => setChoice('forgiven')}
              >
                Perdonar
              </button>
            ) : null}
            <button
              type="button"
              className={`${actionButton} bg-brand-700 text-white hover:bg-brand-900`}
              onClick={() => setChoice('done')}
            >
              Cumplida
            </button>
          </div>
        )
      ) : null}

      {failure ? (
        <div className="mt-2">
          <FormAlert>{failure}</FormAlert>
        </div>
      ) : null}
    </li>
  );
}
