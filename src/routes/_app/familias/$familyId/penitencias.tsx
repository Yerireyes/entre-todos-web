import { useInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { FormAlert, SelectField, buttonSecondary } from '../../../../components/form';
import { PenaltyItem } from '../../../../components/penalty-list';
import { familyQuery, penaltiesQuery } from '../../../../lib/api/queries';
import {
  PENALTY_STATUSES,
  PENALTY_STATUS_LABELS,
  readPenaltyFilters,
  type PenaltyFilters,
} from '../../../../lib/periods/penalties';

/** Penitencias de la familia, con filtros en la URL (`?status=pending&memberId=…`). */
export const Route = createFileRoute('/_app/familias/$familyId/penitencias')({
  validateSearch: (search): PenaltyFilters => readPenaltyFilters(search),
  component: PenaltiesPage,
});

function PenaltiesPage() {
  const { familyId } = Route.useParams();
  const filters = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { data: family } = useSuspenseQuery(familyQuery(familyId));
  const penalties = useInfiniteQuery(penaltiesQuery(familyId, filters));
  // Aviso de una resolución que llegó tarde (otro adulto se adelantó).
  const [notice, setNotice] = useState<string | null>(null);
  // `route.tsx` ya descartó el caso null; si la caché se vacía al salir, no se pinta nada.
  if (!family) return null;

  function setFilter(changes: PenaltyFilters) {
    setNotice(null);
    void navigate({
      search: (current) => readPenaltyFilters({ ...current, ...changes }),
      replace: true,
    });
  }

  const items = penalties.data?.pages.flatMap((page) => page.items) ?? [];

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
        <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">Penitencias</h1>
        <p className="mt-3 max-w-xl text-sm text-brand-100">
          Las que tocaron al cerrar cada periodo a quien no llegó a su meta. Un adulto las da por
          cumplidas; solo quien administra la familia puede perdonarlas.
        </p>
        <Link
          to="/familias/$familyId/reglas"
          params={{ familyId }}
          className="mt-6 inline-block rounded-full bg-white/15 px-4 py-2 text-sm font-bold text-white transition hover:bg-white/25"
        >
          Penitencias y reglas →
        </Link>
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
            setFilter({ status: readPenaltyFilters({ status: event.target.value }).status })
          }
          options={[
            { value: '', label: 'Todos' },
            ...PENALTY_STATUSES.map((status) => ({
              value: status,
              label: PENALTY_STATUS_LABELS[status],
            })),
          ]}
        />
      </div>

      {notice ? <FormAlert>{notice}</FormAlert> : null}

      {penalties.isPending ? (
        <div className="h-48 animate-pulse rounded-2xl bg-white/70" aria-busy />
      ) : penalties.isError ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-ink/75 shadow-sm">
          No se pudieron cargar las penitencias. Inténtalo en un momento.
        </p>
      ) : items.length === 0 ? (
        <p className="py-10 text-center text-ink/70">
          {filters.status || filters.memberId
            ? 'No hay penitencias con estos filtros.'
            : 'Todavía no le ha tocado ninguna penitencia a nadie. 🎉'}
        </p>
      ) : (
        <div className="rounded-2xl bg-white px-5 shadow-sm">
          <ul className="divide-y divide-ink/5">
            {items.map((assignment) => (
              <PenaltyItem
                key={assignment.id}
                family={family}
                assignment={assignment}
                onStale={setNotice}
              />
            ))}
          </ul>
          {penalties.hasNextPage ? (
            <div className="border-t border-ink/5 py-3 text-center">
              <button
                type="button"
                className={buttonSecondary}
                disabled={penalties.isFetchingNextPage}
                onClick={() => void penalties.fetchNextPage()}
              >
                {penalties.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
