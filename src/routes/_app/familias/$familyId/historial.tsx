import { useInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { buttonSecondary } from '../../../../components/form';
import { ClosedPeriodCard, CurrentPeriodCard } from '../../../../components/period-history';
import { closedPeriodsQuery, familyQuery } from '../../../../lib/api/queries';

/** Historial de la familia: el periodo en curso y, debajo, los cerrados. */
export const Route = createFileRoute('/_app/familias/$familyId/historial')({
  component: HistoryPage,
});

function HistoryPage() {
  const { familyId } = Route.useParams();
  const { data: family } = useSuspenseQuery(familyQuery(familyId));
  const periods = useInfiniteQuery(closedPeriodsQuery(familyId));
  // `route.tsx` ya descartó el caso null; si la caché se vacía al salir, no se pinta nada.
  if (!family) return null;

  const items = periods.data?.pages.flatMap((page) => page.items) ?? [];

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
        <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">Historial</h1>
        <p className="mt-3 max-w-xl text-sm text-brand-100">
          Quién llegó a su meta en cada periodo y qué penitencias tocaron al cerrarlo.
        </p>
      </section>

      <CurrentPeriodCard family={family} />

      {periods.isPending ? (
        <div className="h-48 animate-pulse rounded-2xl bg-white/70" aria-busy />
      ) : periods.isError ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-ink/75 shadow-sm">
          No se pudo cargar el historial. Inténtalo en un momento.
        </p>
      ) : items.length === 0 ? (
        <p className="py-10 text-center text-ink/70">
          Todavía no se ha cerrado ningún periodo. Al terminar el actual, aparecerá aquí.
        </p>
      ) : (
        <div className="space-y-4">
          {items.map((period) => (
            <ClosedPeriodCard key={period.start} family={family} period={period} />
          ))}
          {periods.hasNextPage ? (
            <div className="text-center">
              <button
                type="button"
                className={buttonSecondary}
                disabled={periods.isFetchingNextPage}
                onClick={() => void periods.fetchNextPage()}
              >
                {periods.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
