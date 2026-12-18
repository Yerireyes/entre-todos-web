import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { PenaltyCatalogSection, PenaltyRulesSection } from '../../../../components/penalty-rules';
import { familyQuery } from '../../../../lib/api/queries';
import { isFamilyAdmin } from '../../../../lib/families/families';

/** Catálogo de penitencias y reglas. Cualquier miembro lo ve; solo quien administra lo cambia. */
export const Route = createFileRoute('/_app/familias/$familyId/reglas')({
  component: PenaltyRulesPage,
});

function PenaltyRulesPage() {
  const { familyId } = Route.useParams();
  const { data: family } = useSuspenseQuery(familyQuery(familyId));
  // `route.tsx` ya descartó el caso null; si la caché se vacía al salir, no se pinta nada.
  if (!family) return null;
  const canManage = isFamilyAdmin(family);

  return (
    <div className="space-y-8">
      <section className="rounded-3xl bg-brand-700 px-6 py-10 text-white sm:px-10">
        <Link
          to="/familias/$familyId/penitencias"
          params={{ familyId }}
          className="text-sm font-bold text-brand-100 hover:underline"
        >
          ← Penitencias de {family.name}
        </Link>
        <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">Penitencias y reglas</h1>
        <p className="mt-3 max-w-xl text-sm text-brand-100">
          Qué penitencias puede tocar y cuándo.{' '}
          {canManage
            ? 'Nada se borra: lo que se retira deja de usarse, pero lo ya asignado no cambia.'
            : 'Solo quien administra la familia puede cambiarlas.'}
        </p>
      </section>

      <PenaltyRulesSection familyId={familyId} canManage={canManage} />
      <PenaltyCatalogSection familyId={familyId} canManage={canManage} />
    </div>
  );
}
