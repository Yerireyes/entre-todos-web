import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { useMemo, type FormEvent } from 'react';
import {
  FormAlert,
  FormCard,
  SelectField,
  SubmitButton,
  TextField,
} from '../../../components/form';
import { api } from '../../../lib/api/client';
import { familyQuery, myFamiliesQuery } from '../../../lib/api/queries';
import {
  PERIOD_LABELS,
  WEEKDAY_LABELS,
  browserTimeZone,
  createFamily,
  readCreateFamilyForm,
  timeZoneOptions,
  type CreateFamilyInput,
} from '../../../lib/families/families';

export const Route = createFileRoute('/_app/familias/nueva')({
  component: NewFamilyPage,
});

const periodOptions = Object.entries(PERIOD_LABELS).map(([value, label]) => ({ value, label }));
const weekdayOptions = WEEKDAY_LABELS.map((label, day) => ({ value: String(day), label }));

function NewFamilyPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const defaultTimeZone = useMemo(() => browserTimeZone(), []);
  const timeZones = useMemo(
    () => timeZoneOptions(defaultTimeZone).map((zone) => ({ value: zone, label: zone })),
    [defaultTimeZone],
  );

  const create = useMutation({
    mutationFn: (input: CreateFamilyInput) => createFamily(api, input),
    onSuccess: async (result) => {
      if (!result.ok) return;
      const { family } = result;
      queryClient.setQueryData(familyQuery(family.id).queryKey, family);
      await queryClient.invalidateQueries({ queryKey: myFamiliesQuery.queryKey });
      await navigate({ to: '/familias/$familyId', params: { familyId: family.id } });
    },
  });
  const failure = create.data?.ok === false ? create.data.error : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    create.mutate(readCreateFamilyForm(new FormData(event.currentTarget)));
  }

  return (
    <FormCard
      title="Crear familia"
      subtitle="Entrarás como administrador. Todo esto se puede cambiar después."
    >
      <form className="mt-6 space-y-4" onSubmit={submit} noValidate>
        {failure ? <FormAlert>{failure.message}</FormAlert> : null}
        {create.isError ? (
          <FormAlert>No hay conexión con el servidor. Inténtalo de nuevo.</FormAlert>
        ) : null}
        <TextField
          label="Nombre de la familia"
          name="name"
          required
          autoFocus
          maxLength={60}
          placeholder="Casa Reyes"
          error={failure?.fieldErrors.name}
        />
        <SelectField
          label="Zona horaria"
          name="timezone"
          defaultValue={defaultTimeZone}
          options={timeZones}
          error={failure?.fieldErrors.timezone}
          hint="Marca cuándo empieza y termina cada periodo."
        />
        <div className="grid grid-cols-2 gap-4">
          <SelectField
            label="Periodo"
            name="periodType"
            defaultValue="weekly"
            options={periodOptions}
            error={failure?.fieldErrors.periodType}
          />
          <SelectField
            label="La semana empieza el"
            name="weekStartsOn"
            defaultValue="1"
            options={weekdayOptions}
            error={failure?.fieldErrors.weekStartsOn}
          />
        </div>
        <TextField
          label="Meta de puntos por periodo (opcional)"
          name="targetPoints"
          type="number"
          inputMode="numeric"
          min={0}
          max={10_000}
          error={failure?.fieldErrors.targetPoints}
          hint="La meta de toda la familia; se reparte según la capacidad de cada uno. Vacía si cada uno tendrá la suya."
        />
        <SubmitButton pending={create.isPending}>Crear familia</SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm">
        <Link to="/inicio" className="font-bold text-brand-700 hover:underline">
          Volver
        </Link>
      </p>
    </FormCard>
  );
}
