import { Link, Outlet, createFileRoute, notFound } from '@tanstack/react-router';
import { familyQuery } from '../../../../lib/api/queries';

/**
 * Rutas de una familia (`/familias/$familyId/…`). Comprueba una sola vez que la familia
 * existe y que el usuario es miembro; si no, todas muestran lo mismo.
 */
export const Route = createFileRoute('/_app/familias/$familyId')({
  loader: async ({ context, params }) => {
    const family = await context.queryClient.ensureQueryData(familyQuery(params.familyId));
    if (!family) throw notFound();
  },
  notFoundComponent: () => (
    <div className="py-20 text-center">
      <p className="text-lg">Esta familia no existe o no eres miembro. 🧹</p>
      <Link to="/inicio" className="mt-4 inline-block font-bold text-brand-700 hover:underline">
        Volver a tus familias
      </Link>
    </div>
  ),
  component: Outlet,
});
