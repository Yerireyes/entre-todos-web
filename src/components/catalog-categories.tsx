import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api/client';
import type { FormFailure } from '../lib/api/errors';
import { familyCatalogQuery } from '../lib/api/queries';
import type { CatalogCategory, FamilyCatalog } from '../lib/catalog/catalog';
import {
  CATEGORY_ICON_MAX,
  CATEGORY_NAME_MAX,
  CATEGORY_NAME_MIN,
  categoryChanges,
  createCategory,
  deleteCategory,
  isStaleCategoryError,
  moveCategory,
  readCategoryForm,
  removeCategory,
  reorderCategories,
  tasksInCategory,
  updateCategory,
  upsertCategory,
  type CategoryListResult,
  type CategoryResult,
  type DeleteCategoryResult,
} from '../lib/catalog/categories';
import { FormAlert, TextField, buttonPrimary, buttonSecondary, buttonSmall } from './form';

type AnyResult = CategoryResult | CategoryListResult | DeleteCategoryResult;

const OFFLINE: FormFailure = {
  message: 'No hay conexión con el servidor. Inténtalo de nuevo.',
  fieldErrors: {},
};

function failureOf(mutation: { data?: AnyResult | undefined; isError: boolean }) {
  if (mutation.isError) return OFFLINE;
  return mutation.data?.ok === false ? mutation.data.error : null;
}

/**
 * Aplica el resultado al catálogo en caché sin volver a pedirlo. Si otra persona cambió las
 * categorías mientras tanto, lo recarga.
 */
function useApplyCategoryResult(familyId: string) {
  const queryClient = useQueryClient();
  const { queryKey } = familyCatalogQuery(familyId);
  return async (update: (catalog: FamilyCatalog) => FamilyCatalog, result: AnyResult) => {
    if (result.ok) {
      queryClient.setQueryData(queryKey, (catalog) => (catalog ? update(catalog) : catalog));
    } else if (isStaleCategoryError(result.error)) {
      await queryClient.invalidateQueries({ queryKey });
    }
  };
}

const iconOf = (category: CatalogCategory) =>
  category.icon ? `${category.icon} ${category.name}` : category.name;

/** Categorías del catálogo: crear, renombrar, ordenar y quitar. Solo para quien lo gestiona. */
export function CategoryManager({
  familyId,
  catalog,
}: {
  familyId: string;
  catalog: FamilyCatalog;
}) {
  const apply = useApplyCategoryResult(familyId);
  const reorder = useMutation({
    mutationFn: (ids: string[]) => reorderCategories(api, familyId, ids),
    onSuccess: (result) =>
      apply(
        (current) => (result.ok ? { ...current, categories: result.categories } : current),
        result,
      ),
  });
  const reorderFailure = failureOf(reorder);

  function move(categoryId: string, offset: -1 | 1) {
    const ids = moveCategory(catalog.categories, categoryId, offset);
    if (ids) reorder.mutate(ids);
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-bold">Categorías</h2>
        <p className="text-sm text-ink/70">
          Agrupan las tareas, en este orden. Para quitar una, antes hay que mover sus tareas a otra
          categoría.
        </p>
      </div>
      {reorderFailure ? (
        <FormAlert>
          {reorderFailure.code === 'category_order_outdated'
            ? 'Alguien cambió las categorías mientras tanto. Ya están al día: vuelve a ordenarlas.'
            : reorderFailure.message}
        </FormAlert>
      ) : null}
      {catalog.categories.length === 0 ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-ink/75 shadow-sm">
          Todavía no hay categorías.
        </p>
      ) : (
        <ul className="divide-y divide-ink/5 rounded-2xl bg-white px-5 shadow-sm">
          {catalog.categories.map((category, index) => (
            <CategoryRow
              key={category.id}
              familyId={familyId}
              catalog={catalog}
              category={category}
              isFirst={index === 0}
              isLast={index === catalog.categories.length - 1}
              moving={reorder.isPending}
              onMove={(offset) => move(category.id, offset)}
            />
          ))}
        </ul>
      )}
      <NewCategoryForm familyId={familyId} />
    </section>
  );
}

function CategoryRow({
  familyId,
  catalog,
  category,
  isFirst,
  isLast,
  moving,
  onMove,
}: {
  familyId: string;
  catalog: FamilyCatalog;
  category: CatalogCategory;
  isFirst: boolean;
  isLast: boolean;
  moving: boolean;
  onMove: (offset: -1 | 1) => void;
}) {
  const [editing, setEditing] = useState(false);
  const apply = useApplyCategoryResult(familyId);
  const remove = useMutation({
    mutationFn: () => deleteCategory(api, familyId, category.id),
    onSuccess: (result) => apply((current) => removeCategory(current, category.id), result),
  });
  const failure = failureOf(remove);
  const blocking =
    failure?.code === 'category_has_tasks' ? tasksInCategory(catalog.tasks, category.id) : [];

  if (editing) {
    return (
      <li className="py-3">
        <CategoryEditor familyId={familyId} category={category} onDone={() => setEditing(false)} />
      </li>
    );
  }

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 font-semibold">{iconOf(category)}</p>
        <div className="ml-auto flex gap-1">
          <button
            type="button"
            className={buttonSmall}
            disabled={isFirst || moving}
            onClick={() => onMove(-1)}
            aria-label={`Subir ${category.name}`}
          >
            ↑
          </button>
          <button
            type="button"
            className={buttonSmall}
            disabled={isLast || moving}
            onClick={() => onMove(1)}
            aria-label={`Bajar ${category.name}`}
          >
            ↓
          </button>
          <button
            type="button"
            className={buttonSmall}
            onClick={() => {
              remove.reset();
              setEditing(true);
            }}
          >
            Editar
          </button>
          <button
            type="button"
            className={buttonSmall}
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            Quitar
          </button>
        </div>
      </div>
      {failure ? (
        <div className="mt-2 space-y-1">
          <FormAlert>{failure.message}</FormAlert>
          {blocking.length > 0 ? (
            <p className="text-sm text-ink/75">
              Tareas en esta categoría (se cambian con «Editar» en cada una):{' '}
              {blocking
                .map((task) => (task.active ? task.name : `${task.name} (desactivada)`))
                .join(', ')}
              .
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function CategoryEditor({
  familyId,
  category,
  onDone,
}: {
  familyId: string;
  category: CatalogCategory;
  onDone: () => void;
}) {
  const apply = useApplyCategoryResult(familyId);
  const save = useMutation({
    mutationFn: (form: FormData) =>
      updateCategory(api, familyId, category.id, categoryChanges(category, form)),
    onSuccess: async (result) => {
      await apply(
        (current) => (result.ok ? upsertCategory(current, result.category) : current),
        result,
      );
      if (result.ok) onDone();
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (Object.keys(categoryChanges(category, form)).length === 0) return onDone();
    save.mutate(form);
  }

  return (
    <CategoryForm
      category={category}
      failure={failureOf(save)}
      pending={save.isPending}
      submitLabel="Guardar"
      onSubmit={submit}
      onCancel={onDone}
    />
  );
}

function NewCategoryForm({ familyId }: { familyId: string }) {
  const [open, setOpen] = useState(false);
  const apply = useApplyCategoryResult(familyId);
  const add = useMutation({
    mutationFn: (form: FormData) => createCategory(api, familyId, readCategoryForm(form)),
    onSuccess: async (result) => {
      await apply(
        (current) => (result.ok ? upsertCategory(current, result.category) : current),
        result,
      );
      if (result.ok) setOpen(false);
    },
  });

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          add.reset();
          setOpen(true);
        }}
        className="w-full rounded-2xl border-2 border-dashed border-ink/15 p-5 text-sm font-bold text-brand-700 transition hover:border-brand-500 hover:bg-brand-50"
      >
        + Nueva categoría
      </button>
    );
  }

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <h3 className="mb-3 font-bold">Nueva categoría</h3>
      <CategoryForm
        failure={failureOf(add)}
        pending={add.isPending}
        submitLabel="Añadir"
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate(new FormData(event.currentTarget));
        }}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}

function CategoryForm({
  category,
  failure,
  pending,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  category?: CatalogCategory;
  failure: FormFailure | null;
  pending: boolean;
  submitLabel: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  return (
    <form className="space-y-3" onSubmit={onSubmit} noValidate>
      {failure && !failure.fieldErrors.name ? <FormAlert>{failure.message}</FormAlert> : null}
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <TextField
          label="Nombre"
          name="name"
          defaultValue={category?.name}
          required
          autoFocus
          minLength={CATEGORY_NAME_MIN}
          maxLength={CATEGORY_NAME_MAX}
          placeholder="Jardín"
          error={failure?.fieldErrors.name}
        />
        <TextField
          label="Icono"
          name="icon"
          defaultValue={category?.icon ?? ''}
          maxLength={CATEGORY_ICON_MAX}
          placeholder="🌱"
          error={failure?.fieldErrors.icon}
          hint="Opcional."
        />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonSecondary} onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className={buttonPrimary} disabled={pending}>
          {pending ? 'Un momento…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
