import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { FamilySettingsForm, PendingChangeNotice } from '../../../../components/family-settings';
import { familyQuery } from '../../../../lib/api/queries';
import { isFamilyAdmin } from '../../../../lib/families/families';

/** Ajustes de la familia: nombre, permisos, periodo y meta. Solo quien la administra los cambia. */
export const Route = createFileRoute('/_app/familias/$familyId/ajustes')({
  component: FamilySettingsPage,
});

function FamilySettingsPage() {
  const { familyId } = Route.useParams();
  const { data: family } = useSuspenseQuery(familyQuery(familyId));
  // `route.tsx` ya descartó el caso null; si la caché se vacía al salir, no se pinta nada.
  if (!family) return null;
  const canManage = isFamilyAdmin(family);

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
        <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">Ajustes de la familia</h1>
        <p className="mt-3 max-w-xl text-sm text-brand-100">
          El nombre y los permisos cambian al momento. El periodo y la meta, desde el próximo
          periodo, para no cambiar las reglas a mitad de camino.
        </p>
      </section>

      <PendingChangeNotice family={family} canCancel={canManage} />

      {canManage ? (
        <FamilySettingsForm family={family} />
      ) : (
        <p className="rounded-2xl border-2 border-dashed border-ink/15 p-5 text-center text-sm text-ink/70">
          Solo quien administra la familia puede cambiar sus ajustes.
        </p>
      )}
    </div>
  );
}
