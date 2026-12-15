import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { myFamiliesQuery } from '../../lib/api/queries';
import { useSession } from '../../lib/auth/use-session';
import { ROLE_LABELS } from '../../lib/families/families';

export const Route = createFileRoute('/_app/inicio')({
  loader: ({ context }) => context.queryClient.ensureQueryData(myFamiliesQuery),
  component: StartPage,
});

/** Primera pantalla con sesión: las familias del usuario o la invitación a crear la primera. */
function StartPage() {
  const { user: routeUser } = Route.useRouteContext();
  const { user } = useSession();
  const name = (user ?? routeUser).name;
  const { data: families } = useSuspenseQuery(myFamiliesQuery);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-brand-700 px-6 py-10 text-white sm:px-10">
        <p className="text-sm font-bold uppercase tracking-widest text-brand-100">Hola</p>
        <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">{name} 👋</h1>
        <p className="mt-3 max-w-lg text-brand-100">
          {families.length === 0
            ? 'Tu cuenta está lista. El siguiente paso es armar tu familia: sus miembros, las tareas y cuánto pesa cada una.'
            : 'Elige una familia para ver sus miembros y cómo va el periodo.'}
        </p>
      </section>

      {families.length === 0 ? (
        <section className="rounded-2xl border-2 border-dashed border-ink/15 p-8 text-center">
          <h2 className="text-lg font-bold">Todavía no tienes familia</h2>
          <p className="mt-1 text-sm text-ink/70">
            Créala y entrarás como administrador. Después podrás sumar al resto.
          </p>
          <Link
            to="/familias/nueva"
            className="mt-5 inline-block rounded-xl bg-brand-700 px-5 py-2.5 font-bold text-white hover:bg-brand-900"
          >
            Crear familia
          </Link>
        </section>
      ) : (
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Tus familias</h2>
            <Link to="/familias/nueva" className="text-sm font-bold text-brand-700 hover:underline">
              + Crear otra
            </Link>
          </div>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2">
            {families.map((family) => (
              <li key={family.id}>
                <Link
                  to="/familias/$familyId"
                  params={{ familyId: family.id }}
                  className="block rounded-2xl bg-white p-5 shadow-sm transition hover:shadow-md"
                >
                  <span className="text-lg font-extrabold">{family.name}</span>
                  <span className="mt-1 block text-sm text-ink/70">
                    Tu rol: {ROLE_LABELS[family.myRole]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
