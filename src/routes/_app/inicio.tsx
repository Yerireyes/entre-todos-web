import { createFileRoute } from '@tanstack/react-router';
import { useSession } from '../../lib/auth/use-session';

export const Route = createFileRoute('/_app/inicio')({
  component: StartPage,
});

/** Primera pantalla con sesión. Crear la familia es la siguiente fase. */
function StartPage() {
  const { user: routeUser } = Route.useRouteContext();
  const { user } = useSession();
  const name = (user ?? routeUser).name;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-brand-700 px-6 py-10 text-white sm:px-10">
        <p className="text-sm font-bold uppercase tracking-widest text-brand-100">Hola</p>
        <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">{name} 👋</h1>
        <p className="mt-3 max-w-lg text-brand-100">
          Tu cuenta está lista. El siguiente paso es armar tu familia: sus miembros, las tareas y
          cuánto pesa cada una.
        </p>
      </section>
      <section className="rounded-2xl border-2 border-dashed border-ink/15 p-6 text-center">
        <h2 className="text-lg font-bold">Crear familia</h2>
        <p className="mt-1 text-sm text-ink/70">Disponible muy pronto.</p>
      </section>
    </div>
  );
}
