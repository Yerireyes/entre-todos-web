import { useQuery } from '@tanstack/react-query';
import { defaultCatalogQuery } from '../lib/api/queries';

/** Catálogo base servido por la API (GET /api/v1/catalog/default). */
export function DefaultCatalog() {
  const catalog = useQuery(defaultCatalogQuery);

  if (catalog.isPending) {
    return (
      <div className="mt-6 grid gap-4 md:grid-cols-2" aria-busy>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-56 animate-pulse rounded-2xl bg-white/70" />
        ))}
      </div>
    );
  }

  if (catalog.isError) {
    return (
      <p className="mt-6 rounded-2xl bg-white p-5 text-sm text-ink/75 shadow-sm">
        No se pudo cargar el catálogo: la API no responde. Levanta <code>entre-todos-api</code> con{' '}
        <code>pnpm dev</code>.
      </p>
    );
  }

  return (
    <div className="mt-6 grid gap-4 md:grid-cols-2">
      {catalog.data.categories.map((category) => (
        <div key={category.key} className="rounded-2xl bg-white p-5 shadow-sm">
          <h3 className="flex items-center gap-2 font-bold">
            <span aria-hidden>{category.icon}</span> {category.name}
          </h3>
          <ul className="mt-3 divide-y divide-ink/5">
            {category.tasks.map((task) => (
              <li key={task.name} className="flex items-center justify-between py-2 text-sm">
                <span>{task.name}</span>
                <span className="rounded-full bg-brand-50 px-2.5 py-0.5 font-bold text-brand-700">
                  {task.points} pts
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
