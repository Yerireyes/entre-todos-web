import { useInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { SelectField, buttonSecondary } from '../../../../components/form';
import { PointAdjustmentForm, PointAdjustmentItem } from '../../../../components/point-adjustments';
import { familyQuery, pointAdjustmentsQuery } from '../../../../lib/api/queries';
import {
  canAdjustPoints,
  readAdjustmentFilters,
  type PointAdjustmentFilters,
} from '../../../../lib/periods/point-adjustments';

/** Bonos y descuentos de la familia, con el filtro de miembro en la URL (`?memberId=…`). */
export const Route = createFileRoute('/_app/familias/$familyId/puntos')({
  validateSearch: (search): PointAdjustmentFilters => readAdjustmentFilters(search),
  component: PointAdjustmentsPage,
});

function PointAdjustmentsPage() {
  const { familyId } = Route.useParams();
  const filters = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { data: family } = useSuspenseQuery(familyQuery(familyId));
  const adjustments = useInfiniteQuery(pointAdjustmentsQuery(familyId, filters));
  // `route.tsx` ya descartó el caso null; si la caché se vacía al salir, no se pinta nada.
  if (!family) return null;

  const me = family.members.find((member) => member.isMe);
  const mine = me !== undefined && filters.memberId === me.id;
  const items = adjustments.data?.pages.flatMap((page) => page.items) ?? [];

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
        <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
          {mine ? '¿Por qué cambiaron mis puntos?' : 'Bonos y descuentos'}
        </h1>
        <p className="mt-3 max-w-xl text-sm text-brand-100">
          Además de las tareas aprobadas, quien administra la familia puede dar puntos de más o
          quitarlos, siempre con un motivo. Cuentan en el periodo en que se dan.
        </p>
      </section>

      {canAdjustPoints(family) ? <PointAdjustmentForm family={family} /> : null}

      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <SelectField
          label="Quién"
          name="memberId"
          value={filters.memberId ?? ''}
          onChange={(event) =>
            void navigate({
              search: readAdjustmentFilters({ memberId: event.target.value }),
              replace: true,
            })
          }
          options={[
            { value: '', label: 'Todos' },
            ...family.members.map((member) => ({
              value: member.id,
              label: member.isMe ? `${member.displayName} (tú)` : member.displayName,
            })),
          ]}
        />
      </div>

      {adjustments.isPending ? (
        <div className="h-48 animate-pulse rounded-2xl bg-white/70" aria-busy />
      ) : adjustments.isError ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-ink/75 shadow-sm">
          No se pudieron cargar los ajustes. Inténtalo en un momento.
        </p>
      ) : items.length === 0 ? (
        <p className="py-10 text-center text-ink/70">
          {mine
            ? 'Tus puntos solo vienen de tus tareas aprobadas: nadie te ha dado bonos ni descuentos.'
            : filters.memberId
              ? 'Este miembro no ha recibido bonos ni descuentos.'
              : 'Todavía no se ha dado ningún bono ni descuento.'}
        </p>
      ) : (
        <div className="rounded-2xl bg-white px-5 shadow-sm">
          <ul className="divide-y divide-ink/5">
            {items.map((adjustment) => (
              <PointAdjustmentItem key={adjustment.id} family={family} adjustment={adjustment} />
            ))}
          </ul>
          {adjustments.hasNextPage ? (
            <div className="border-t border-ink/5 py-3 text-center">
              <button
                type="button"
                className={buttonSecondary}
                disabled={adjustments.isFetchingNextPage}
                onClick={() => void adjustments.fetchNextPage()}
              >
                {adjustments.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
