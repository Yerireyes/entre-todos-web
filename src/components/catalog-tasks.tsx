import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api/client';
import type { FormFailure } from '../lib/api/errors';
import { familyCatalogQuery } from '../lib/api/queries';
import {
  createTask,
  isStaleCatalogError,
  readTaskForm,
  taskChanges,
  updateTask,
  upsertTask,
  type CatalogCategory,
  type CatalogTask,
  type CreateTaskInput,
  type TaskResult,
  type UpdateTaskInput,
} from '../lib/catalog/catalog';
import { FormAlert, SelectField, TextField, buttonPrimary, buttonSecondary } from './form';

/**
 * Tras guardar una tarea, la pone en su sitio en el catálogo en caché sin pedirlo de nuevo.
 * Si la API dice que el catálogo en pantalla está desactualizado, lo recarga.
 */
function useApplyTaskResult(familyId: string) {
  const queryClient = useQueryClient();
  const { queryKey } = familyCatalogQuery(familyId);
  return async (result: TaskResult) => {
    if (result.ok) {
      queryClient.setQueryData(queryKey, (catalog) =>
        catalog ? upsertTask(catalog, result.task) : catalog,
      );
    } else if (isStaleCatalogError(result.error)) {
      await queryClient.invalidateQueries({ queryKey });
    }
  };
}

function failureOf(mutation: { data?: TaskResult | undefined; isError: boolean }) {
  if (mutation.isError) {
    return { message: 'No hay conexión con el servidor. Inténtalo de nuevo.', fieldErrors: {} };
  }
  return mutation.data?.ok === false ? mutation.data.error : null;
}

/** Botón de acción de una fila de la lista: más pequeño que los de un formulario. */
const buttonSmall =
  'rounded-lg px-2.5 py-1 text-xs font-bold text-ink/70 transition hover:bg-ink/5 disabled:opacity-60';

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export function TaskRow({
  familyId,
  task,
  categories,
  canManage,
}: {
  familyId: string;
  task: CatalogTask;
  categories: readonly CatalogCategory[];
  canManage: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const apply = useApplyTaskResult(familyId);

  const toggleActive = useMutation({
    mutationFn: () => updateTask(api, familyId, task.id, { active: !task.active }),
    onSuccess: apply,
  });
  const failure = failureOf(toggleActive);

  if (editing) {
    return (
      <li className="py-3">
        <TaskEditor
          familyId={familyId}
          task={task}
          categories={categories}
          onDone={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li className={`py-3 ${task.active ? '' : 'opacity-70'}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 font-semibold">{task.name}</p>
        <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-0.5 text-sm font-bold text-brand-700">
          {task.points} pts
        </span>
      </div>
      {task.description ? <p className="text-sm text-ink/70">{task.description}</p> : null}
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3">
        <p className="text-xs text-ink/60">
          {[
            task.estimatedMinutes === null ? null : formatMinutes(task.estimatedMinutes),
            task.isDefault ? null : 'Propia de la familia',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {canManage ? (
          <div className="ml-auto flex gap-1">
            {task.active ? (
              <button type="button" className={buttonSmall} onClick={() => setEditing(true)}>
                Editar
              </button>
            ) : null}
            <button
              type="button"
              className={buttonSmall}
              disabled={toggleActive.isPending}
              onClick={() => toggleActive.mutate()}
            >
              {task.active ? 'Desactivar' : 'Reactivar'}
            </button>
          </div>
        ) : null}
      </div>
      {failure ? (
        <div className="mt-2">
          <FormAlert>{failure.message}</FormAlert>
        </div>
      ) : null}
    </li>
  );
}

function TaskEditor({
  familyId,
  task,
  categories,
  onDone,
}: {
  familyId: string;
  task: CatalogTask;
  categories: readonly CatalogCategory[];
  onDone: () => void;
}) {
  const apply = useApplyTaskResult(familyId);
  const save = useMutation({
    mutationFn: (changes: UpdateTaskInput) => updateTask(api, familyId, task.id, changes),
    onSuccess: async (result) => {
      await apply(result);
      if (result.ok) onDone();
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const changes = taskChanges(task, new FormData(event.currentTarget));
    if (Object.keys(changes).length === 0) return onDone();
    save.mutate(changes);
  }

  return (
    <TaskForm
      task={task}
      categories={categories}
      failure={failureOf(save)}
      pending={save.isPending}
      submitLabel="Guardar"
      pendingLabel="Guardando…"
      onSubmit={submit}
      onCancel={onDone}
      note={
        task.isDefault
          ? 'Viene del catálogo base: los cambios solo afectan a tu familia.'
          : 'Los registros anteriores conservan sus puntos.'
      }
    />
  );
}

/** Alta de una tarea propia de la familia. */
export function NewTaskForm({
  familyId,
  categories,
}: {
  familyId: string;
  categories: readonly CatalogCategory[];
}) {
  const [open, setOpen] = useState(false);
  const apply = useApplyTaskResult(familyId);
  const add = useMutation({
    mutationFn: (input: CreateTaskInput) => createTask(api, familyId, input),
    onSuccess: async (result) => {
      await apply(result);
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
        + Nueva tarea
      </button>
    );
  }

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <h3 className="mb-3 font-bold">Nueva tarea</h3>
      <TaskForm
        categories={categories}
        failure={failureOf(add)}
        pending={add.isPending}
        submitLabel="Añadir"
        pendingLabel="Añadiendo…"
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate(readTaskForm(new FormData(event.currentTarget)));
        }}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}

/** Campos de una tarea, para crearla o editarla. Las reglas las valida la API. */
function TaskForm({
  task,
  categories,
  failure,
  pending,
  submitLabel,
  pendingLabel,
  onSubmit,
  onCancel,
  note,
}: {
  task?: CatalogTask;
  categories: readonly CatalogCategory[];
  failure: FormFailure | null;
  pending: boolean;
  submitLabel: string;
  pendingLabel: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  note?: string;
}) {
  const categoryOptions = [
    ...categories.map((category) => ({
      value: category.id,
      label: category.icon ? `${category.icon} ${category.name}` : category.name,
    })),
    { value: '', label: 'Sin categoría' },
  ];

  return (
    <form className="space-y-3" onSubmit={onSubmit} noValidate>
      {failure ? <FormAlert>{failure.message}</FormAlert> : null}
      <TextField
        label="Nombre"
        name="name"
        defaultValue={task?.name}
        required
        autoFocus
        maxLength={80}
        error={failure?.fieldErrors.name}
      />
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Categoría"
          name="categoryId"
          defaultValue={task ? (task.categoryId ?? '') : (categories[0]?.id ?? '')}
          options={categoryOptions}
          error={failure?.fieldErrors.categoryId}
        />
        <TextField
          label="Puntos"
          name="points"
          type="number"
          inputMode="numeric"
          required
          min={1}
          max={100}
          defaultValue={task?.points}
          error={failure?.fieldErrors.points}
          hint="De 1 a 100."
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Minutos (opcional)"
          name="estimatedMinutes"
          type="number"
          inputMode="numeric"
          min={1}
          max={600}
          defaultValue={task?.estimatedMinutes ?? ''}
          error={failure?.fieldErrors.estimatedMinutes}
          hint="Lo que suele tardar."
        />
        <TextField
          label="Descripción (opcional)"
          name="description"
          maxLength={280}
          defaultValue={task?.description ?? ''}
          error={failure?.fieldErrors.description}
        />
      </div>
      {note ? <p className="text-xs text-ink/60">{note}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonSecondary} onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className={buttonPrimary} disabled={pending}>
          {pending ? pendingLabel : submitLabel}
        </button>
      </div>
    </form>
  );
}
