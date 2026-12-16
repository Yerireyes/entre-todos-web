import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { currentPeriodQuery } from '../lib/api/queries';
import type { Family } from '../lib/families/families';
import {
  periodResultRows,
  periodSummary,
  type ClosedPeriod,
  type PeriodResultRow,
} from '../lib/periods/closed-periods';
import { PENALTY_STATUS_LABELS, type PenaltyStatus } from '../lib/periods/penalties';
import { formatPeriod, progressBar } from '../lib/periods/periods';
import { ProgressRow } from './period-progress';

const PENALTY_STYLES: Record<PenaltyStatus, string> = {
  pending: 'bg-sun/20 text-ink hover:bg-sun/30',
  done: 'bg-brand-50 text-brand-700 hover:bg-brand-100',
  forgiven: 'bg-ink/5 text-ink/70 hover:bg-ink/10',
};

/** El periodo en curso, encabezando el historial; el detalle y el registro están en la familia. */
export function CurrentPeriodCard({ family }: { family: Family }) {
  const period = useQuery(currentPeriodQuery(family.id));
  if (period.isPending) {
    return <div className="h-40 animate-pulse rounded-2xl bg-white/70" aria-busy />;
  }
  if (period.isError || !period.data) {
    return (
      <p className="rounded-2xl bg-white p-5 text-sm text-ink/75 shadow-sm">
        No se pudo cargar el periodo en curso. Inténtalo en un momento.
      </p>
    );
  }
  const progress = period.data;
  const byId = new Map(family.members.map((member) => [member.id, member]));
  return (
    <section className="rounded-2xl border-2 border-brand-100 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-bold">{formatPeriod(progress.period, family.timezone)}</h2>
        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-700">
          En curso
        </span>
      </div>
      <ul className="mt-4 space-y-4">
        {progress.members.map((item) => {
          const member = byId.get(item.memberId);
          return member ? (
            <ProgressRow key={item.memberId} member={member} progress={item} />
          ) : null;
        })}
      </ul>
    </section>
  );
}

/** Un periodo cerrado: quién llegó a su meta y qué penitencias asignó su cierre. */
export function ClosedPeriodCard({ family, period }: { family: Family; period: ClosedPeriod }) {
  const rows = periodResultRows(period, family.members);
  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-bold">{formatPeriod(period, family.timezone)}</h2>
        <p className="text-sm text-ink/70">{periodSummary(period)}</p>
      </div>
      <ul className="mt-4 space-y-4">
        {rows.map((row) => (
          <ResultRow key={row.result.memberId} familyId={family.id} row={row} />
        ))}
      </ul>
    </section>
  );
}

function ResultRow({ familyId, row }: { familyId: string; row: PeriodResultRow }) {
  const { result } = row;
  // Sin meta (0) la API la da por cumplida; se muestran solo los puntos, sin barra.
  const hasTarget = result.targetPoints > 0;
  const bar = progressBar({ ...result, pendingPoints: 0 });
  const color = row.color ? { backgroundColor: row.color } : {};
  return (
    <li className={row.inactive ? 'opacity-60' : undefined}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <p className="min-w-0 truncate font-bold">
          {row.name}
          {row.inactive ? <span className="font-semibold text-ink/60"> · de baja</span> : null}
        </p>
        <p className="shrink-0 text-ink/75">
          <span className="font-bold text-ink">{result.earnedPoints}</span>
          {hasTarget ? ` de ${result.targetPoints} pts` : ' pts · sin meta'}
          {hasTarget ? (
            result.met ? (
              <span className="font-bold text-brand-700"> · ✓ Cumplida</span>
            ) : (
              <span className="font-bold text-coral"> · No llegó</span>
            )
          ) : null}
        </p>
      </div>
      {hasTarget ? (
        <div
          className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-ink/10"
          role="img"
          aria-label={`${result.earnedPoints} de ${result.targetPoints} puntos`}
        >
          <div
            // Sin llegar, gris: el color del miembro podría confundirse con el de un aviso.
            className={`h-full ${result.met ? 'bg-brand-500' : 'bg-ink/30'}`}
            style={{ width: `${bar.earned * 100}%`, ...(result.met ? color : {}) }}
          />
        </div>
      ) : null}
      {result.penalties.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {result.penalties.map((penalty) => (
            <li key={penalty.id}>
              <Link
                to="/familias/$familyId/penitencias"
                params={{ familyId }}
                search={{ memberId: result.memberId, status: penalty.status }}
                className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold transition ${PENALTY_STYLES[penalty.status]}`}
              >
                {penalty.name} · {PENALTY_STATUS_LABELS[penalty.status]}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
