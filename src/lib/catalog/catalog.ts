import type { Client } from 'openapi-fetch';
import { ApiResponseError, toFormFailure, type FormFailure } from '../api/errors';
import type { components, paths } from '../api/schema';

type Schemas = components['schemas'];
type ApiClient = Client<paths>;

export type FamilyCatalog = Schemas['FamilyCatalog'];
export type CatalogCategory = Schemas['CatalogCategory'];
export type CatalogTask = Schemas['CatalogTask'];
export type CreateTaskInput = Schemas['CreateTaskBody'];
export type UpdateTaskInput = Schemas['UpdateTaskBody'];

export type TaskResult = { ok: true; task: CatalogTask } | { ok: false; error: FormFailure };

/** Tareas de una categoría, o de ninguna (`category: null`, «Sin categoría»). */
export interface TaskGroup {
  category: CatalogCategory | null;
  tasks: CatalogTask[];
}

/**
 * Catálogo de la familia, o `null` si no existe o el usuario no es miembro (404), igual que
 * `getFamily`.
 */
export async function getFamilyCatalog(
  client: ApiClient,
  familyId: string,
): Promise<FamilyCatalog | null> {
  const { data, response } = await client.GET('/api/v1/families/{familyId}/catalog', {
    params: { path: { familyId } },
  });
  if (data) return data;
  if (response.status === 404 || response.status === 400) return null;
  throw new ApiResponseError(response.status);
}

/** Crea una tarea propia de la familia. Solo para quien gestiona el catálogo (`canManage`). */
export async function createTask(
  client: ApiClient,
  familyId: string,
  input: CreateTaskInput,
): Promise<TaskResult> {
  const { data, error, response } = await client.POST('/api/v1/families/{familyId}/tasks', {
    params: { path: { familyId } },
    body: input,
  });
  if (data) return { ok: true, task: data };
  return { ok: false, error: toTaskFailure(error, response.status) };
}

/** Cambia solo lo que se envía; `active: false` la retira del catálogo sin borrar su historial. */
export async function updateTask(
  client: ApiClient,
  familyId: string,
  taskId: string,
  changes: UpdateTaskInput,
): Promise<TaskResult> {
  const { data, error, response } = await client.PATCH(
    '/api/v1/families/{familyId}/tasks/{taskId}',
    { params: { path: { familyId, taskId } }, body: changes },
  );
  if (data) return { ok: true, task: data };
  return { ok: false, error: toTaskFailure(error, response.status) };
}

/** Un nombre repetido es un error del campo nombre, no de todo el formulario. */
function toTaskFailure(error: unknown, status: number): FormFailure {
  const failure = toFormFailure(error, status);
  if (failure.code !== 'task_name_taken') return failure;
  return {
    message: 'Revisa los datos de la tarea.',
    fieldErrors: { ...failure.fieldErrors, name: failure.message },
    code: failure.code,
  };
}

/** Errores tras los que el catálogo en pantalla está desactualizado y hay que recargarlo. */
export function isStaleCatalogError(failure: FormFailure): boolean {
  return (
    failure.code === 'task_not_found' ||
    failure.code === 'category_not_found' ||
    failure.code === 'cannot_manage_catalog'
  );
}

/**
 * Agrupa las tareas por categoría, en el orden de las categorías, con «Sin categoría» al
 * final. Las categorías sin tareas no se muestran. Dentro de cada grupo se respeta el orden
 * de la API (de menos a más puntos).
 */
export function groupTasks(
  categories: readonly CatalogCategory[],
  tasks: readonly CatalogTask[],
): TaskGroup[] {
  const known = new Set(categories.map((category) => category.id));
  const groups: TaskGroup[] = categories.map((category) => ({
    category,
    tasks: tasks.filter((task) => task.categoryId === category.id),
  }));
  // Una categoría que no viene en la lista se trata como «Sin categoría».
  groups.push({
    category: null,
    tasks: tasks.filter((task) => task.categoryId === null || !known.has(task.categoryId)),
  });
  return groups.filter((group) => group.tasks.length > 0);
}

const byName = new Intl.Collator('es', { sensitivity: 'base' });

/** Orden de la API: de menos a más puntos y, a igualdad, por nombre. */
function compareTasks(a: CatalogTask, b: CatalogTask): number {
  return a.points - b.points || byName.compare(a.name, b.name);
}

/**
 * El catálogo con la tarea creada o editada en su sitio, sin volver a pedirlo a la API.
 * Una tarea desactivada desaparece para quien no gestiona el catálogo.
 */
export function upsertTask(catalog: FamilyCatalog, task: CatalogTask): FamilyCatalog {
  const others = catalog.tasks.filter((current) => current.id !== task.id);
  const visible = task.active || catalog.canManage;
  return { ...catalog, tasks: (visible ? [...others, task] : others).toSorted(compareTasks) };
}

/**
 * Lee el formulario de una tarea. No valida: las reglas (longitudes, rangos, nombre único)
 * son de la API, y sus errores se muestran junto a cada campo.
 */
export function readTaskForm(form: FormData): CreateTaskInput {
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const optionalNumber = (name: string) => (text(name) === '' ? null : Number(text(name)));
  return {
    name: text('name'),
    categoryId: text('categoryId') || null,
    points: Number(text('points')),
    description: text('description') || null,
    estimatedMinutes: optionalNumber('estimatedMinutes'),
  };
}

/**
 * Compara el formulario de edición con la tarea y devuelve solo lo que cambió (la API exige al
 * menos un campo). Un objeto vacío significa que no hay nada que guardar.
 */
export function taskChanges(task: CatalogTask, form: FormData): UpdateTaskInput {
  const next = readTaskForm(form);
  const changes: UpdateTaskInput = {};
  if (next.name !== task.name) changes.name = next.name;
  if (next.categoryId !== task.categoryId) changes.categoryId = next.categoryId;
  if (next.points !== task.points) changes.points = next.points;
  if (next.description !== task.description) changes.description = next.description;
  if (next.estimatedMinutes !== task.estimatedMinutes) {
    changes.estimatedMinutes = next.estimatedMinutes;
  }
  return changes;
}
