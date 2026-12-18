import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import { api } from '../lib/api/client';
import { familyCatalogQuery, familyQuery, myFamiliesQuery } from '../lib/api/queries';
import {
  PERIOD_LABELS,
  WEEKDAY_LABELS,
  timeZoneOptions,
  type Family,
} from '../lib/families/families';
import {
  EDITABLE_PERIOD_TYPES,
  FAMILY_NAME_MAX,
  FAMILY_NAME_MIN,
  SETTING_LABELS,
  cancelPendingChange,
  describePendingChange,
  familyChanges,
  formatEffectiveFrom,
  isEmptyChange,
  scheduledPeriod,
  updateFamily,
  type FamilySettings,
  type UpdateFamilyInput,
} from '../lib/families/settings';
import { FormAlert, SelectField, TextField, buttonPrimary, buttonSecondary } from './form';

const weekdayOptions = WEEKDAY_LABELS.map((label, day) => ({ value: String(day), label }));
const settingKeys = Object.keys(SETTING_LABELS) as Array<keyof FamilySettings>;

/** Al guardar, la familia vuelve de la API: se usa tal cual y se refresca lo que depende de ella. */
function useSaveFamily(family: Family) {
  const queryClient = useQueryClient();
  return async (next: Family) => {
    queryClient.setQueryData(familyQuery(family.id).queryKey, next);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: myFamiliesQuery.queryKey }),
      // Quién puede editar el catálogo depende de `adultsCanManageCatalog`.
      queryClient.invalidateQueries({ queryKey: familyCatalogQuery(family.id).queryKey }),
    ]);
  };
}

/** Formulario de ajustes de la familia (solo para quien la administra). */
export function FamilySettingsForm({ family }: { family: Family }) {
  const saveFamily = useSaveFamily(family);
  const [nothingToSave, setNothingToSave] = useState(false);
  const scheduled = scheduledPeriod(family);
  const timeZones = useMemo(
    () => timeZoneOptions(scheduled.timezone).map((zone) => ({ value: zone, label: zone })),
    [scheduled.timezone],
  );
  // `monthly` ya no se puede elegir, pero una familia antigua puede tenerlo.
  const periodOptions = [
    ...(scheduled.periodType === 'monthly' ? (['monthly'] as const) : []),
    ...EDITABLE_PERIOD_TYPES,
  ].map((value) => ({ value, label: PERIOD_LABELS[value] }));

  const save = useMutation({
    mutationFn: (changes: UpdateFamilyInput) => updateFamily(api, family.id, changes),
    onSuccess: async (result) => {
      if (result.ok) await saveFamily(result.family);
    },
  });
  const failure = save.data?.ok === false ? save.data.error : null;
  const saved = save.data?.ok === true && !save.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const changes = familyChanges(family, new FormData(event.currentTarget));
    setNothingToSave(isEmptyChange(changes));
    if (isEmptyChange(changes)) {
      save.reset();
      return;
    }
    save.mutate(changes);
  }

  // Tras guardar o cancelar un cambio, el formulario se vuelve a pintar con los valores nuevos.
  const formKey = JSON.stringify([family.name, family.settings, scheduled]);

  return (
    <form key={formKey} className="space-y-6" onSubmit={submit} noValidate>
      <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm sm:p-6">
        <div>
          <h2 className="text-lg font-bold">La familia</h2>
          <p className="text-sm text-ink/70">Estos cambios valen al momento.</p>
        </div>
        <TextField
          label="Nombre"
          name="name"
          required
          minLength={FAMILY_NAME_MIN}
          maxLength={FAMILY_NAME_MAX}
          defaultValue={family.name}
          error={failure?.fieldErrors.name}
          hint={`De ${FAMILY_NAME_MIN} a ${FAMILY_NAME_MAX} caracteres.`}
        />
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Permisos</legend>
          {settingKeys.map((key) => (
            <label key={key} className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                name={key}
                defaultChecked={family.settings[key]}
                className="mt-0.5 size-4 shrink-0 accent-brand-700"
              />
              {SETTING_LABELS[key]}
            </label>
          ))}
        </fieldset>
      </section>

      <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm sm:p-6">
        <div>
          <h2 className="text-lg font-bold">Periodo y meta</h2>
          <p className="text-sm text-ink/70">
            Valen desde el próximo periodo: el que está en curso termina con las reglas con las que
            empezó.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Periodo"
            name="periodType"
            defaultValue={scheduled.periodType}
            options={periodOptions}
            error={failure?.fieldErrors.periodType}
          />
          <SelectField
            label="La semana empieza el"
            name="weekStartsOn"
            defaultValue={String(scheduled.weekStartsOn)}
            options={weekdayOptions}
            error={failure?.fieldErrors.weekStartsOn}
          />
        </div>
        <SelectField
          label="Zona horaria"
          name="timezone"
          defaultValue={scheduled.timezone}
          options={timeZones}
          error={failure?.fieldErrors.timezone}
          hint="Marca cuándo empieza y termina cada periodo."
        />
        <TextField
          label="Meta de puntos por periodo (opcional)"
          name="targetPoints"
          type="number"
          inputMode="numeric"
          min={0}
          max={10_000}
          defaultValue={scheduled.targetPoints ?? ''}
          error={failure?.fieldErrors.targetPoints}
          hint="La meta de toda la familia; se reparte según la capacidad de cada uno. Vacía si cada uno tiene la suya."
        />
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={buttonPrimary} disabled={save.isPending}>
          {save.isPending ? 'Guardando…' : 'Guardar los cambios'}
        </button>
        <p role="status" className="text-sm font-semibold text-brand-700">
          {saved ? 'Guardado.' : nothingToSave ? 'No hay cambios que guardar.' : null}
        </p>
      </div>
      {failure ? <FormAlert>{failure.message}</FormAlert> : null}
      {save.isError ? (
        <FormAlert>No hay conexión con el servidor. Inténtalo de nuevo.</FormAlert>
      ) : null}
    </form>
  );
}

/**
 * Cambio de periodo programado: qué cambia y desde cuándo. Quien administra puede cancelarlo.
 * `tone` adapta los colores al fondo (la cabecera de la familia es oscura).
 */
export function PendingChangeNotice({
  family,
  canCancel,
  tone = 'light',
}: {
  family: Family;
  canCancel: boolean;
  tone?: 'light' | 'dark';
}) {
  const saveFamily = useSaveFamily(family);
  const cancel = useMutation({
    mutationFn: () => cancelPendingChange(api, family.id),
    onSuccess: async (result) => {
      if (result.ok) await saveFamily({ ...family, pendingChange: null });
    },
  });
  const change = family.pendingChange;
  if (!change) return null;

  const failure = cancel.data?.ok === false ? cancel.data.error : null;
  const box = tone === 'dark' ? 'bg-white/10 text-white' : 'bg-sun/25 text-ink shadow-sm';

  return (
    <div role="note" className={`rounded-2xl px-4 py-3 text-sm ${box}`}>
      <p className="font-bold">
        Cambio programado desde el {formatEffectiveFrom(change.effectiveFrom, family.timezone)}
      </p>
      <ul className="mt-1 list-inside list-disc">
        {describePendingChange(change).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {canCancel ? (
        <button
          type="button"
          onClick={() => cancel.mutate()}
          disabled={cancel.isPending}
          className={`${buttonSecondary} -ml-4 mt-1`}
        >
          {cancel.isPending ? 'Cancelando…' : 'Cancelar el cambio'}
        </button>
      ) : null}
      {failure ? <FormAlert>{failure.message}</FormAlert> : null}
      {cancel.isError ? (
        <FormAlert>No hay conexión con el servidor. Inténtalo de nuevo.</FormAlert>
      ) : null}
    </div>
  );
}
