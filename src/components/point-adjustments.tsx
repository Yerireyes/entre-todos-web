import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api/client';
import type { Family } from '../lib/families/families';
import { memberName } from '../lib/periods/penalties';
import {
  ADJUSTMENT_MAX_POINTS,
  ADJUSTMENT_REASON_MAX,
  adjustableMembers,
  createPointAdjustment,
  formatAdjustmentPoints,
  isStaleAdjustmentError,
  readAdjustmentForm,
  type CreatePointAdjustmentInput,
  type PointAdjustment,
} from '../lib/periods/point-adjustments';
import { formatLogDate } from '../lib/periods/task-logs';
import { FormAlert, SelectField, TextField, buttonPrimary, buttonSecondary } from './form';

/**
 * Formulario de un admin para dar un bono o aplicar un descuento a otro miembro. Cuenta desde
 * ese momento en el periodo en curso, así que al guardarlo se recarga el progreso.
 */
export function PointAdjustmentForm({ family }: { family: Family }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState<PointAdjustment | null>(null);
  // Mensaje de la API si el miembro elegido se dio de baja mientras tanto.
  const [stale, setStale] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: (input: CreatePointAdjustmentInput) => createPointAdjustment(api, family.id, input),
    onSuccess: async (result) => {
      if (result.ok) {
        setOpen(false);
        setLast(result.adjustment);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['families', 'period', family.id] }),
          queryClient.invalidateQueries({ queryKey: ['families', 'point-adjustments', family.id] }),
        ]);
      } else if (isStaleAdjustmentError(result.error)) {
        // Se dio de baja en otra sesión. Se cierra el formulario para que la lista recargada no
        // deje elegido a otro miembro sin que se note, y al reabrirlo ya no se ofrece.
        setOpen(false);
        setStale(result.error.message);
        await queryClient.invalidateQueries({ queryKey: ['families', 'detail', family.id] });
      }
    },
  });
  const failure = create.isError
    ? { message: 'No hay conexión con el servidor. Inténtalo de nuevo.', fieldErrors: {} }
    : create.data?.ok === false
      ? create.data.error
      : null;

  const members = adjustableMembers(family);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    create.mutate(readAdjustmentForm(new FormData(event.currentTarget)));
  }

  if (!open) {
    return (
      <div className="space-y-3">
        {stale ? <FormAlert>{stale}</FormAlert> : null}
        {last ? (
          <p role="status" className="rounded-xl bg-brand-50 px-3 py-2 text-sm font-semibold">
            {formatAdjustmentPoints(last.points)} para {memberName(last.memberId, family.members)}:
            «{last.reason}».
          </p>
        ) : null}
        <button
          type="button"
          className={`${buttonPrimary} w-full py-2.5`}
          disabled={members.length === 0}
          onClick={() => {
            create.reset();
            setLast(null);
            setStale(null);
            setOpen(true);
          }}
        >
          Dar un bono o un descuento
        </button>
        {members.length === 0 ? (
          <p className="text-center text-sm text-ink/70">
            No hay otros miembros activos a quienes ajustar los puntos.
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <form className="space-y-3 rounded-2xl bg-white p-4 shadow-sm" onSubmit={submit} noValidate>
      <h2 className="font-bold">Dar un bono o un descuento</h2>
      <p className="text-sm text-ink/70">
        Cuenta desde ahora en el periodo en curso. El motivo lo verá el miembro.
      </p>
      {failure ? <FormAlert>{failure.message}</FormAlert> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField
          label="A quién"
          name="memberId"
          autoFocus
          options={members.map((member) => ({ value: member.id, label: member.displayName }))}
          error={failure?.fieldErrors.memberId}
        />
        <SelectField
          label="Tipo"
          name="kind"
          options={[
            { value: 'bonus', label: 'Bono' },
            { value: 'discount', label: 'Descuento' },
          ]}
        />
        <TextField
          label="Puntos"
          name="amount"
          type="number"
          inputMode="numeric"
          min={1}
          max={ADJUSTMENT_MAX_POINTS}
          step={1}
          defaultValue="5"
          hint={`De 1 a ${ADJUSTMENT_MAX_POINTS}`}
          error={failure?.fieldErrors.points}
        />
      </div>
      <TextField
        label="Motivo"
        name="reason"
        maxLength={ADJUSTMENT_REASON_MAX}
        placeholder="P. ej. «Ayudó sin que se lo pidieran»"
        error={failure?.fieldErrors.reason}
      />
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonSecondary} onClick={() => setOpen(false)}>
          Cancelar
        </button>
        <button type="submit" className={buttonPrimary} disabled={create.isPending}>
          {create.isPending ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  );
}

/** Un ajuste del listado: los puntos con signo, a quién, el motivo y quién lo aplicó. */
export function PointAdjustmentItem({
  family,
  adjustment,
}: {
  family: Family;
  adjustment: PointAdjustment;
}) {
  const bonus = adjustment.points > 0;
  return (
    <li className="flex items-start justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="font-semibold">{memberName(adjustment.memberId, family.members)}</p>
        <p className="text-sm text-ink/80">«{adjustment.reason}»</p>
        <p className="mt-0.5 text-xs text-ink/60">
          {bonus ? 'Bono' : 'Descuento'} de{' '}
          {memberName(adjustment.createdByMemberId, family.members)} ·{' '}
          {formatLogDate(adjustment.effectiveAt, family.timezone)}
        </p>
      </div>
      <span
        className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm font-bold ${
          bonus ? 'bg-brand-50 text-brand-700' : 'bg-coral/10 text-coral'
        }`}
      >
        {formatAdjustmentPoints(adjustment.points)}
      </span>
    </li>
  );
}
