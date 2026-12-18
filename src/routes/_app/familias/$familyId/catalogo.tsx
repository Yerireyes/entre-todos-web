import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute, notFound } from '@tanstack/react-router';
import { CategoryManager } from '../../../../components/catalog-categories';
import { NewTaskForm, TaskRow } from '../../../../components/catalog-tasks';
import { familyCatalogQuery, familyQuery } from '../../../../lib/api/queries';
import { groupTasks } from '../../../../lib/catalog/catalog';

export const Route = createFileRoute('/_app/familias/$familyId/catalogo')({
  loader: async ({ context, params }) => {
    const catalog = await context.queryClient.ensureQueryData(familyCatalogQuery(params.familyId));
    if (!catalog) throw notFound();
  },
  component: CatalogPage,
});

function CatalogPage() {
  const { familyId } = Route.useParams();
  const { data: family } = useSuspenseQuery(familyQuery(familyId));
  const { data: catalog } = useSuspenseQuery(familyCatalogQuery(familyId));
  // Los loaders ya descartaron el caso null; si la caché se vacía al salir, no se pinta nada.
  if (!family || !catalog) return null;

  const active = catalog.tasks.filter((task) => task.active);
  const inactive = catalog.tasks.filter((task) => !task.active);
  const groups = groupTasks(catalog.categories, active);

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
        <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">Catálogo de tareas</h1>
        <p className="mt-3 max-w-xl text-sm text-brand-100">
          Lo que vale cada tarea en tu familia. Empieza con el catálogo base y se adapta a tu casa.
        </p>
      </section>

      {catalog.canManage ? (
        <NewTaskForm familyId={familyId} categories={catalog.categories} />
      ) : (
        <p className="rounded-2xl border-2 border-dashed border-ink/15 p-5 text-center text-sm text-ink/70">
          Solo quien gestiona el catálogo puede crear o editar tareas.
        </p>
      )}

      {groups.length === 0 ? (
        <p className="py-10 text-center text-ink/70">Todavía no hay tareas activas.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {groups.map((group) => (
            <section
              key={group.category?.id ?? 'sin-categoria'}
              className="rounded-2xl bg-white p-5 shadow-sm"
            >
              <h2 className="flex items-center gap-2 font-bold">
                {group.category?.icon ? <span aria-hidden>{group.category.icon}</span> : null}
                {group.category?.name ?? 'Sin categoría'}
              </h2>
              <ul className="mt-1 divide-y divide-ink/5">
                {group.tasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    familyId={familyId}
                    task={task}
                    categories={catalog.categories}
                    canManage={catalog.canManage}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {inactive.length > 0 ? (
        <section>
          <h2 className="text-lg font-bold">Desactivadas</h2>
          <p className="mt-1 text-sm text-ink/70">
            Los demás miembros no las ven. Conservan su historial y se pueden reactivar.
          </p>
          <ul className="mt-3 divide-y divide-ink/5 rounded-2xl bg-white px-5 shadow-sm">
            {inactive.map((task) => (
              <TaskRow
                key={task.id}
                familyId={familyId}
                task={task}
                categories={catalog.categories}
                canManage={catalog.canManage}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {catalog.canManage ? <CategoryManager familyId={familyId} catalog={catalog} /> : null}
    </div>
  );
}
