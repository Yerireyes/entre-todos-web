import type { Client } from 'openapi-fetch';
import { toFormFailure, type FormFailure } from '../api/errors';
import type { components, paths } from '../api/schema';
import type { CatalogCategory, CatalogTask, FamilyCatalog } from './catalog';

type Schemas = components['schemas'];
type ApiClient = Client<paths>;

export type CreateCategoryInput = Schemas['CreateCategoryBody'];
export type UpdateCategoryInput = Schemas['UpdateCategoryBody'];

export type CategoryResult =
  { ok: true; category: CatalogCategory } | { ok: false; error: FormFailure };
export type CategoryListResult =
  { ok: true; categories: CatalogCategory[] } | { ok: false; error: FormFailure };
export type DeleteCategoryResult = { ok: true } | { ok: false; error: FormFailure };

/** Límites que valida la API. */
export const CATEGORY_NAME_MIN = 2;
export const CATEGORY_NAME_MAX = 40;
export const CATEGORY_ICON_MAX = 16;

/** Un nombre repetido es un error del campo nombre, no de todo el formulario. */
function toCategoryFailure(error: unknown, status: number): FormFailure {
  const failure = toFormFailure(error, status);
  if (failure.code !== 'category_name_taken') return failure;
  return {
    message: 'Revisa los datos de la categoría.',
    fieldErrors: { ...failure.fieldErrors, name: failure.message },
    code: failure.code,
  };
}

/** Crea una categoría; la API la añade al final. */
export async function createCategory(
  client: ApiClient,
  familyId: string,
  input: CreateCategoryInput,
): Promise<CategoryResult> {
  const { data, error, response } = await client.POST('/api/v1/families/{familyId}/categories', {
    params: { path: { familyId } },
    body: input,
  });
  if (data) return { ok: true, category: data };
  return { ok: false, error: toCategoryFailure(error, response.status) };
}

export async function updateCategory(
  client: ApiClient,
  familyId: string,
  categoryId: string,
  changes: UpdateCategoryInput,
): Promise<CategoryResult> {
  const { data, error, response } = await client.PATCH(
    '/api/v1/families/{familyId}/categories/{categoryId}',
    { params: { path: { familyId, categoryId } }, body: changes },
  );
  if (data) return { ok: true, category: data };
  return { ok: false, error: toCategoryFailure(error, response.status) };
}

/** Guarda el orden completo: todas las categorías de la familia, cada una una vez. */
export async function reorderCategories(
  client: ApiClient,
  familyId: string,
  categoryIds: string[],
): Promise<CategoryListResult> {
  const { data, error, response } = await client.PUT(
    '/api/v1/families/{familyId}/categories/order',
    { params: { path: { familyId } }, body: { categoryIds } },
  );
  if (data) return { ok: true, categories: data.categories };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/** Quita una categoría; solo se puede si ninguna tarea la usa, tampoco las desactivadas. */
export async function deleteCategory(
  client: ApiClient,
  familyId: string,
  categoryId: string,
): Promise<DeleteCategoryResult> {
  const { error, response } = await client.DELETE(
    '/api/v1/families/{familyId}/categories/{categoryId}',
    { params: { path: { familyId, categoryId } } },
  );
  if (response.ok) return { ok: true };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/** Errores tras los que las categorías en pantalla están desactualizadas: se recarga el catálogo. */
export function isStaleCategoryError(failure: FormFailure): boolean {
  return (
    failure.code === 'category_order_outdated' ||
    failure.code === 'category_not_found' ||
    failure.code === 'cannot_manage_catalog'
  );
}

/** Lee el formulario de una categoría; el icono vacío es `null`. */
export function readCategoryForm(form: FormData): CreateCategoryInput {
  const text = (key: string) => String(form.get(key) ?? '').trim();
  return { name: text('name'), icon: text('icon') || null };
}

/** Solo lo que cambió al editar una categoría. Vacío: nada que guardar. */
export function categoryChanges(category: CatalogCategory, form: FormData): UpdateCategoryInput {
  const next = readCategoryForm(form);
  const changes: UpdateCategoryInput = {};
  if (next.name !== category.name) changes.name = next.name;
  if (next.icon !== category.icon) changes.icon = next.icon;
  return changes;
}

/**
 * Ids en el orden que resulta de mover una categoría un puesto (`-1` sube, `1` baja). `null` si
 * no se puede mover más allá del principio o del final.
 */
export function moveCategory(
  categories: readonly CatalogCategory[],
  categoryId: string,
  offset: -1 | 1,
): string[] | null {
  const ids = categories.map((category) => category.id);
  const from = ids.indexOf(categoryId);
  const to = from + offset;
  if (from === -1 || to < 0 || to >= ids.length) return null;
  [ids[from], ids[to]] = [ids[to]!, ids[from]!];
  return ids;
}

/** Tareas de una categoría (también las desactivadas): las que impiden quitarla. */
export function tasksInCategory(tasks: readonly CatalogTask[], categoryId: string): CatalogTask[] {
  return tasks.filter((task) => task.categoryId === categoryId);
}

/** El catálogo con la categoría creada o editada en su sitio (las nuevas van al final). */
export function upsertCategory(catalog: FamilyCatalog, category: CatalogCategory): FamilyCatalog {
  const exists = catalog.categories.some((current) => current.id === category.id);
  return {
    ...catalog,
    categories: exists
      ? catalog.categories.map((current) => (current.id === category.id ? category : current))
      : [...catalog.categories, category],
  };
}

export function removeCategory(catalog: FamilyCatalog, categoryId: string): FamilyCatalog {
  return {
    ...catalog,
    categories: catalog.categories.filter((category) => category.id !== categoryId),
  };
}
