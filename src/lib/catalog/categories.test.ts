import { describe, expect, it } from 'vitest';
import { createFakeApi, json } from '../auth/fake-api.test-helper';
import type { CatalogTask, FamilyCatalog } from './catalog';
import {
  categoryChanges,
  createCategory,
  deleteCategory,
  isStaleCategoryError,
  moveCategory,
  readCategoryForm,
  removeCategory,
  reorderCategories,
  tasksInCategory,
  upsertCategory,
} from './categories';

const FAMILY_ID = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4e';
const BASE = `/api/v1/families/${FAMILY_ID}/categories`;
const KITCHEN = '0193b0a6-7c1e-7f3a-9d2b-000000000001';
const CLEANING = '0193b0a6-7c1e-7f3a-9d2b-000000000002';
const GARDEN = '0193b0a6-7c1e-7f3a-9d2b-000000000003';

const kitchen = { id: KITCHEN, name: 'Cocina', icon: '🍳' };
const cleaning = { id: CLEANING, name: 'Limpieza', icon: '🧹' };
const garden = { id: GARDEN, name: 'Jardín', icon: null };

function task(id: string, categoryId: string | null, active = true): CatalogTask {
  return {
    id,
    name: id,
    categoryId,
    description: null,
    points: 2,
    estimatedMinutes: null,
    isDefault: true,
    active,
  };
}

const catalog: FamilyCatalog = { canManage: true, categories: [kitchen, cleaning], tasks: [] };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe('categorías del catálogo', () => {
  it('lee el formulario: el icono vacío es null y solo envía lo que cambió', () => {
    expect(readCategoryForm(form({ name: ' Jardín ', icon: ' ' }))).toEqual({
      name: 'Jardín',
      icon: null,
    });
    expect(categoryChanges(kitchen, form({ name: 'Cocina', icon: '🍳' }))).toEqual({});
    expect(categoryChanges(kitchen, form({ name: 'Cocina', icon: '' }))).toEqual({ icon: null });
    expect(categoryChanges(kitchen, form({ name: 'Cocinar', icon: '🍳' }))).toEqual({
      name: 'Cocinar',
    });
  });

  it('un nombre repetido es un error del campo nombre', async () => {
    const api = createFakeApi();
    api.on('POST', BASE, () =>
      json(409, {
        statusCode: 409,
        code: 'category_name_taken',
        message: 'Ya hay una categoría con ese nombre',
      }),
    );
    const result = await createCategory(api.client, FAMILY_ID, { name: 'cocina', icon: null });
    expect(result).toEqual({
      ok: false,
      error: {
        message: 'Revisa los datos de la categoría.',
        fieldErrors: { name: 'Ya hay una categoría con ese nombre' },
        code: 'category_name_taken',
      },
    });
  });

  it('mover una categoría da el orden completo; en los extremos no se mueve', () => {
    const categories = [kitchen, cleaning, garden];
    expect(moveCategory(categories, GARDEN, -1)).toEqual([KITCHEN, GARDEN, CLEANING]);
    expect(moveCategory(categories, KITCHEN, 1)).toEqual([CLEANING, KITCHEN, GARDEN]);
    expect(moveCategory(categories, KITCHEN, -1)).toBeNull();
    expect(moveCategory(categories, GARDEN, 1)).toBeNull();
  });

  it('guarda el orden y devuelve las categorías ordenadas', async () => {
    const api = createFakeApi();
    api.on('PUT', `${BASE}/order`, () => json(200, { categories: [cleaning, kitchen] }));

    expect(await reorderCategories(api.client, FAMILY_ID, [CLEANING, KITCHEN])).toEqual({
      ok: true,
      categories: [cleaning, kitchen],
    });
    expect(await api.calls[0]?.json()).toEqual({ categoryIds: [CLEANING, KITCHEN] });
  });

  it('un orden desactualizado pide recargar', async () => {
    const api = createFakeApi();
    api.on('PUT', `${BASE}/order`, () =>
      json(409, { statusCode: 409, code: 'category_order_outdated', message: 'Cambió' }),
    );
    const result = await reorderCategories(api.client, FAMILY_ID, [KITCHEN]);
    expect(result.ok === false && isStaleCategoryError(result.error)).toBe(true);
  });

  it('quitar: 204 o el motivo de la API', async () => {
    const api = createFakeApi();
    api.on(
      'DELETE',
      `${BASE}/${KITCHEN}`,
      () => new Response(null, { status: 204 }),
      () => json(409, { statusCode: 409, code: 'category_has_tasks', message: 'Tiene tareas' }),
    );
    expect(await deleteCategory(api.client, FAMILY_ID, KITCHEN)).toEqual({ ok: true });
    expect(await deleteCategory(api.client, FAMILY_ID, KITCHEN)).toEqual({
      ok: false,
      error: { message: 'Tiene tareas', fieldErrors: {}, code: 'category_has_tasks' },
    });
  });

  it('las tareas de una categoría incluyen las desactivadas', () => {
    const tasks = [
      task('a', KITCHEN),
      task('b', KITCHEN, false),
      task('c', CLEANING),
      task('d', null),
    ];
    expect(tasksInCategory(tasks, KITCHEN).map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('actualiza el catálogo en caché', () => {
    expect(upsertCategory(catalog, garden).categories).toEqual([kitchen, cleaning, garden]);
    const renamed = { ...kitchen, name: 'Cocinar' };
    expect(upsertCategory(catalog, renamed).categories).toEqual([renamed, cleaning]);
    expect(removeCategory(catalog, KITCHEN).categories).toEqual([cleaning]);
  });
});
