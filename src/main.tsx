import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createRouter } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { session } from './lib/api/client';
import { routeTree } from './routeTree.gen';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
  },
});

const router = createRouter({
  routeTree,
  context: { queryClient, session },
  defaultPreload: 'intent',
  scrollRestoration: true,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

// Al entrar o salir (aquí o en otra pestaña) se re-evalúan los guards de las rutas; al salir,
// además, se descartan los datos del usuario anterior.
let previousStatus = session.getSnapshot().status;
session.subscribe(() => {
  const { status } = session.getSnapshot();
  if (status === previousStatus) return;
  if (previousStatus === 'authenticated' && status === 'anonymous') queryClient.removeQueries();
  previousStatus = status;
  void router.invalidate();
});

const root = document.getElementById('root');
if (!root) throw new Error('No se encontró #root');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
