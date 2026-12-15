import { Outlet, createFileRoute, redirect } from '@tanstack/react-router';

/**
 * Layout sin URL propia que agrupa las rutas que exigen sesión (`src/routes/_app/*`).
 * Sin sesión, manda al login y guarda a dónde se quería ir.
 */
export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ context, location }) => {
    const { status, user } = await context.session.ready();
    if (status !== 'authenticated' || !user) {
      throw redirect({ to: '/login', search: { redirect: location.href } });
    }
    return { user };
  },
  component: Outlet,
});
