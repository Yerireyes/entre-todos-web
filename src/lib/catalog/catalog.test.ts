import { describe, expect, it } from 'vitest';
import { createFakeApi, json } from '../auth/fake-api.test-helper';
import {
  createTask,
  getFamilyCatalog,
  groupTasks,
  isStaleCatalogError,
  readTaskForm,
  taskChanges,
  updateTask,
  upsertTask,
  type CatalogTask,
  type FamilyCatalog,
} from './catalog';

const FAMILY_ID = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4e';
const KITCHEN = '0193b0a6-7c1e-7f3a-9d2b-000000000001';
const CLEANING = '0193b0a6-7c1e-7f3a-9d2b-000000000002';

function task(overrides: Partial<CatalogTask> & Pick<CatalogTask, 'id' | 'name'>): CatalogTask {
  return {
    categoryId: KITCHEN,
    description: null,
    points: 2,
    estimatedMinutes: null,
    isDefault: true,
    active: true,
    ...overrides,
  };
}

const table = task({ id: 't1', name: 'Poner la mesa', points: 2 });
const dishes = task({ id: 't2', name: 'Lavar los platos', points: 4 });
const bed = task({ id: 't3', name: 'Tender la cama', categoryId: CLEANING, points: 1 });

const catalog: FamilyCatalog = {
  canManage: true,
  categories: [
    { id: KITCHEN, name: 'Cocina', icon: '🍳' },
    { id: CLEANING, name: 'Limpieza', icon: '🧹' },
  ],
  tasks: [bed, table, dishes],
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

describe('catálogo de la familia', () => {
  it('trae el catálogo', async () => {
    const api = createFakeApi();
    api.on('GET', `/api/v1/families/${FAMILY_ID}/catalog`, () => json(200, catalog));

    expect(await getFamilyCatalog(api.client, FAMILY_ID)).toEqual(catalog);
  });

  it('una familia ajena o inexistente es null', async () => {
    const api = createFakeApi();
    api.on('GET', `/api/v1/families/${FAMILY_ID}/catalog`, () =>
      json(404, { statusCode: 404, message: 'No existe', code: 'family_not_found' }),
    );

    expect(await getFamilyCatalog(api.client, FAMILY_ID)).toBeNull();
  });

  it('crea una tarea enviando el formulario tal cual', async () => {
    const api = createFakeApi();
    const created = task({ id: 't9', name: 'Regar las plantas', isDefault: false });
    api.on('POST', `/api/v1/families/${FAMILY_ID}/tasks`, () => json(201, created));
    const input = {
      name: 'Regar las plantas',
      categoryId: null,
      points: 2,
      description: null,
      estimatedMinutes: 10,
    };

    expect(await createTask(api.client, FAMILY_ID, input)).toEqual({ ok: true, task: created });
    expect(await api.calls[0]!.json()).toEqual(input);
  });

  it('un nombre repetido queda junto al campo nombre', async () => {
    const api = createFakeApi();
    api.on('POST', `/api/v1/families/${FAMILY_ID}/tasks`, () =>
      json(409, {
        statusCode: 409,
        message: 'Ya hay una tarea con ese nombre',
        code: 'task_name_taken',
      }),
    );

    const result = await createTask(api.client, FAMILY_ID, {
      name: 'lavar los platos',
      categoryId: null,
      points: 3,
      description: null,
      estimatedMinutes: null,
    });
    expect(result).toEqual({
      ok: false,
      error: {
        message: 'Revisa los datos de la tarea.',
        fieldErrors: { name: 'Ya hay una tarea con ese nombre' },
        code: 'task_name_taken',
      },
    });
  });

  it('edita solo lo enviado', async () => {
    const api = createFakeApi();
    const updated = { ...dishes, active: false };
    api.on('PATCH', `/api/v1/families/${FAMILY_ID}/tasks/t2`, () => json(200, updated));

    expect(await updateTask(api.client, FAMILY_ID, 't2', { active: false })).toEqual({
      ok: true,
      task: updated,
    });
    expect(await api.calls[0]!.json()).toEqual({ active: false });
  });

  it('una tarea o categoría que ya no existe obliga a recargar el catálogo', async () => {
    const api = createFakeApi();
    api.on('PATCH', `/api/v1/families/${FAMILY_ID}/tasks/t2`, () =>
      json(404, { statusCode: 404, message: 'No existe', code: 'task_not_found' }),
    );

    const result = await updateTask(api.client, FAMILY_ID, 't2', { points: 5 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(isStaleCatalogError(result.error)).toBe(true);
    expect(isStaleCatalogError({ message: 'x', fieldErrors: {}, code: 'task_name_taken' })).toBe(
      false,
    );
  });
});

describe('agrupar y actualizar', () => {
  it('agrupa por categoría en su orden, con «Sin categoría» al final y sin grupos vacíos', () => {
    const loose = task({ id: 't4', name: 'Pasear al perro', categoryId: null, points: 3 });
    const orphan = task({ id: 't5', name: 'Otra', categoryId: 'desconocida', points: 5 });
    const groups = groupTasks(
      [...catalog.categories, { id: 'vacia', name: 'Vacía', icon: null }],
      [bed, table, loose, dishes, orphan],
    );

    expect(
      groups.map((group) => [group.category?.name ?? null, group.tasks.map((t) => t.id)]),
    ).toEqual([
      ['Cocina', ['t1', 't2']],
      ['Limpieza', ['t3']],
      [null, ['t4', 't5']],
    ]);
  });

  it('una tarea nueva entra en su sitio: por puntos y, a igualdad, por nombre', () => {
    const watering = task({ id: 't9', name: 'Barrer', points: 2 });

    expect(upsertTask(catalog, watering).tasks.map((t) => t.id)).toEqual(['t3', 't9', 't1', 't2']);
  });

  it('una tarea editada se reemplaza y se reordena', () => {
    const cheaper = { ...dishes, points: 1 };

    expect(upsertTask(catalog, cheaper).tasks.map((t) => [t.id, t.points])).toEqual([
      ['t2', 1],
      ['t3', 1],
      ['t1', 2],
    ]);
  });

  it('una tarea desactivada se queda para quien gestiona y desaparece para los demás', () => {
    const inactive = { ...table, active: false };

    expect(upsertTask(catalog, inactive).tasks).toContainEqual(inactive);
    expect(upsertTask({ ...catalog, canManage: false }, inactive).tasks).not.toContainEqual(
      expect.objectContaining({ id: 't1' }),
    );
  });
});

describe('formulario de una tarea', () => {
  it('lo vacío y opcional se envía como null', () => {
    expect(
      readTaskForm(
        form({
          name: '  Regar las plantas ',
          categoryId: '',
          points: '3',
          description: ' ',
          estimatedMinutes: '',
        }),
      ),
    ).toEqual({
      name: 'Regar las plantas',
      categoryId: null,
      points: 3,
      description: null,
      estimatedMinutes: null,
    });
  });

  it('al editar solo envía lo que cambió', () => {
    const fields = {
      name: 'Lavar los platos',
      categoryId: KITCHEN,
      points: '5',
      description: 'Y secarlos',
      estimatedMinutes: '',
    };

    expect(taskChanges(dishes, form(fields))).toEqual({ points: 5, description: 'Y secarlos' });
  });

  it('sin cambios devuelve un objeto vacío', () => {
    const fields = {
      name: dishes.name,
      categoryId: KITCHEN,
      points: String(dishes.points),
      description: '',
      estimatedMinutes: '',
    };

    expect(taskChanges(dishes, form(fields))).toEqual({});
  });

  it('dejar un campo opcional vacío lo borra (null) y quitar la categoría también', () => {
    const withExtras = { ...dishes, description: 'Y secarlos', estimatedMinutes: 15 };
    const fields = {
      name: dishes.name,
      categoryId: '',
      points: String(dishes.points),
      description: '',
      estimatedMinutes: '',
    };

    expect(taskChanges(withExtras, form(fields))).toEqual({
      categoryId: null,
      description: null,
      estimatedMinutes: null,
    });
  });
});
