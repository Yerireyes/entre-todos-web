import type { QueryClient } from '@tanstack/react-query';
import { Link, Outlet, createRootRouteWithContext, useNavigate } from '@tanstack/react-router';
import type { Session } from '../lib/auth/session';
import { useSession } from '../lib/auth/use-session';

export interface RouterContext {
  queryClient: QueryClient;
  session: Session;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: () => <p className="py-20 text-center text-lg">Esta página no existe. 🧹</p>,
});

function RootLayout() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-4 sm:px-6">
      <header className="flex items-center justify-between py-5">
        <Link to="/" className="flex items-center gap-2.5">
          <img src="/icon.svg" alt="" className="size-9" />
          <span className="text-xl font-extrabold tracking-tight text-brand-900">Entre Todos</span>
        </Link>
        <AccountNav />
      </header>
      <WakingNotice />
      <main className="flex-1 pb-16">
        <Outlet />
      </main>
    </div>
  );
}

/** Mientras la API despierta (o vuelve la red), la sesión reintenta sola: se avisa para que no parezca colgada. */
function WakingNotice() {
  const { waking } = useSession();
  if (!waking) return null;
  return (
    <p
      role="status"
      className="mb-4 flex items-center gap-3 rounded-2xl bg-sun/25 px-4 py-3 text-sm font-semibold text-ink"
    >
      <span
        aria-hidden="true"
        className="size-4 shrink-0 animate-spin rounded-full border-2 border-ink/25 border-t-ink"
      />
      Conectando con el servidor… Si estaba dormido, tarda unos segundos en despertar.
    </p>
  );
}

const navLink = 'rounded-full px-3 py-1.5 hover:bg-brand-50';
const navActive = { className: 'bg-brand-50 text-brand-700' };

function AccountNav() {
  const { status, user } = useSession();
  const navigate = useNavigate();
  const { session } = Route.useRouteContext();

  async function logout() {
    await session.logout();
    await navigate({ to: '/' });
  }

  return (
    <nav className="flex items-center gap-2 text-sm font-semibold">
      {status === 'authenticated' && user ? (
        <>
          <Link to="/inicio" className={navLink} activeProps={navActive}>
            {user.name}
          </Link>
          <button type="button" onClick={logout} className={`${navLink} text-ink/70`}>
            Salir
          </button>
        </>
      ) : (
        <>
          <Link to="/" className={navLink} activeProps={navActive} activeOptions={{ exact: true }}>
            Inicio
          </Link>
          <Link
            to="/login"
            className="rounded-full bg-brand-700 px-4 py-1.5 text-white hover:bg-brand-900"
            aria-busy={status === 'loading'}
          >
            Entrar
          </Link>
        </>
      )}
    </nav>
  );
}
