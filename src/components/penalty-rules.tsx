import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api/client';
import type { FormFailure } from '../lib/api/errors';
import { penaltyCatalogQuery, penaltyRulesQuery } from '../lib/api/queries';
import {
  MISSES_MAX,
  MISSES_MIN,
  PENALTY_DESCRIPTION_MAX,
  PENALTY_NAME_MAX,
  PENALTY_NAME_MIN,
  RULE_MODE_LABELS,
  RULE_NAME_MAX,
  RULE_NAME_MIN,
  WINDOW_MAX,
  WINDOW_MIN,
  createPenalty,
  createPenaltyRule,
  describeRulePenalty,
  describeRuleTrigger,
  isStaleRulesError,
  penaltyChanges,
  readPenaltyForm,
  readRuleForm,
  ruleChanges,
  updatePenalty,
  updatePenaltyRule,
  upsertById,
  type Penalty,
  type PenaltyResult,
  type PenaltyRule,
  type RuleMode,
  type RuleResult,
} from '../lib/periods/penalty-rules';
import {
  FormAlert,
  SelectField,
  TextField,
  buttonPrimary,
  buttonSecondary,
  buttonSmall,
} from './form';

const OFFLINE: FormFailure = {
  message: 'No hay conexión con el servidor. Inténtalo de nuevo.',
  fieldErrors: {},
};

function failureOf(mutation: {
  data?: PenaltyResult | RuleResult | undefined;
  isError: boolean;
}): FormFailure | null {
  if (mutation.isError) return OFFLINE;
  return mutation.data?.ok === false ? mutation.data.error : null;
}

/** Los nombres repetidos se señalan en su campo, como un error de validación. */
function withNameError(failure: FormFailure | null): FormFailure | null {
  if (failure?.code !== 'penalty_name_taken') return failure;
  return { ...failure, fieldErrors: { ...failure.fieldErrors, name: failure.message } };
}

/**
 * Tras guardar una penitencia, la pone en su sitio en caché. Las reglas muestran su nombre y si
 * está activa, así que también se recargan.
 */
function useApplyPenaltyResult(familyId: string) {
  const queryClient = useQueryClient();
  const catalogKey = penaltyCatalogQuery(familyId).queryKey;
  const rulesKey = penaltyRulesQuery(familyId).queryKey;
  return async (result: PenaltyResult) => {
    if (result.ok) {
      queryClient.setQueryData(catalogKey, (list) =>
        list ? upsertById(list, result.penalty) : list,
      );
      await queryClient.invalidateQueries({ queryKey: rulesKey });
    } else if (isStaleRulesError(result.error)) {
      await queryClient.invalidateQueries({ queryKey: catalogKey });
    }
  };
}

function useApplyRuleResult(familyId: string) {
  const queryClient = useQueryClient();
  const { queryKey } = penaltyRulesQuery(familyId);
  return async (result: RuleResult) => {
    if (result.ok) {
      queryClient.setQueryData(queryKey, (list) => (list ? upsertById(list, result.rule) : list));
    } else if (isStaleRulesError(result.error)) {
      await queryClient.invalidateQueries({ queryKey });
      await queryClient.invalidateQueries({ queryKey: penaltyCatalogQuery(familyId).queryKey });
    }
  };
}

const card = 'rounded-2xl bg-white px-5 shadow-sm';
const addButton =
  'w-full rounded-2xl border-2 border-dashed border-ink/15 p-5 text-sm font-bold text-brand-700 transition hover:border-brand-500 hover:bg-brand-50';

// ── Penitencias ─────────────────────────────────────────────────────────────────────────────

/** Catálogo de penitencias de la familia. Cualquier miembro lo ve; solo un admin lo cambia. */
export function PenaltyCatalogSection({
  familyId,
  canManage,
}: {
  familyId: string;
  canManage: boolean;
}) {
  const catalog = useQuery(penaltyCatalogQuery(familyId));
  const penalties = catalog.data ?? [];
  const noneActive = catalog.isSuccess && !penalties.some((penalty) => penalty.active);

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-bold">Penitencias</h2>
        <p className="text-sm text-ink/70">
          Entre estas se elige la que toca. Una retirada ya no se elige, pero las ya asignadas no
          cambian.
        </p>
      </div>
      {noneActive ? (
        <FormAlert>
          No hay ninguna penitencia activa: aunque alguien no llegue a su meta, no le tocará nada.
        </FormAlert>
      ) : null}
      {catalog.isPending ? (
        <div className="h-32 animate-pulse rounded-2xl bg-white/70" aria-busy />
      ) : catalog.isError ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-ink/75 shadow-sm">
          No se pudieron cargar las penitencias. Inténtalo en un momento.
        </p>
      ) : (
        <ul className={`${card} divide-y divide-ink/5`}>
          {penalties.map((penalty) => (
            <PenaltyRow
              key={penalty.id}
              familyId={familyId}
              penalty={penalty}
              canManage={canManage}
            />
          ))}
        </ul>
      )}
      {canManage ? <NewPenaltyForm familyId={familyId} /> : null}
    </section>
  );
}

function PenaltyRow({
  familyId,
  penalty,
  canManage,
}: {
  familyId: string;
  penalty: Penalty;
  canManage: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const apply = useApplyPenaltyResult(familyId);
  const toggle = useMutation({
    mutationFn: () => updatePenalty(api, familyId, penalty.id, { active: !penalty.active }),
    onSuccess: apply,
  });
  const failure = failureOf(toggle);

  if (editing) {
    return (
      <li className="py-3">
        <PenaltyEditor familyId={familyId} penalty={penalty} onDone={() => setEditing(false)} />
      </li>
    );
  }

  return (
    <li className={`py-3 ${penalty.active ? '' : 'opacity-70'}`}>
      <p className="font-semibold">{penalty.name}</p>
      {penalty.description ? <p className="text-sm text-ink/70">{penalty.description}</p> : null}
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3">
        <p className="text-xs text-ink/60">
          {[penalty.isDefault ? null : 'Propia de la familia', penalty.active ? null : 'Retirada']
            .filter(Boolean)
            .join(' · ')}
        </p>
        {canManage ? (
          <div className="ml-auto flex gap-1">
            {penalty.active ? (
              <button type="button" className={buttonSmall} onClick={() => setEditing(true)}>
                Editar
              </button>
            ) : null}
            <button
              type="button"
              className={buttonSmall}
              disabled={toggle.isPending}
              onClick={() => toggle.mutate()}
            >
              {penalty.active ? 'Retirar' : 'Reactivar'}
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

function PenaltyEditor({
  familyId,
  penalty,
  onDone,
}: {
  familyId: string;
  penalty: Penalty;
  onDone: () => void;
}) {
  const apply = useApplyPenaltyResult(familyId);
  const save = useMutation({
    mutationFn: (form: FormData) =>
      updatePenalty(api, familyId, penalty.id, penaltyChanges(penalty, form)),
    onSuccess: async (result) => {
      await apply(result);
      if (result.ok) onDone();
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (Object.keys(penaltyChanges(penalty, form)).length === 0) return onDone();
    save.mutate(form);
  }

  return (
    <PenaltyForm
      penalty={penalty}
      failure={withNameError(failureOf(save))}
      pending={save.isPending}
      submitLabel="Guardar"
      onSubmit={submit}
      onCancel={onDone}
      note={
        penalty.isDefault
          ? 'Viene del catálogo base: los cambios solo afectan a tu familia.'
          : undefined
      }
    />
  );
}

function NewPenaltyForm({ familyId }: { familyId: string }) {
  const [open, setOpen] = useState(false);
  const apply = useApplyPenaltyResult(familyId);
  const add = useMutation({
    mutationFn: (form: FormData) => createPenalty(api, familyId, readPenaltyForm(form)),
    onSuccess: async (result) => {
      await apply(result);
      if (result.ok) setOpen(false);
    },
  });

  if (!open) {
    return (
      <button
        type="button"
        className={addButton}
        onClick={() => {
          add.reset();
          setOpen(true);
        }}
      >
        + Nueva penitencia
      </button>
    );
  }

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <h3 className="mb-3 font-bold">Nueva penitencia</h3>
      <PenaltyForm
        failure={withNameError(failureOf(add))}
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

function PenaltyForm({
  penalty,
  failure,
  pending,
  submitLabel,
  onSubmit,
  onCancel,
  note,
}: {
  penalty?: Penalty;
  failure: FormFailure | null;
  pending: boolean;
  submitLabel: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  note?: string | undefined;
}) {
  return (
    <form className="space-y-3" onSubmit={onSubmit} noValidate>
      {failure && !failure.fieldErrors.name ? <FormAlert>{failure.message}</FormAlert> : null}
      <TextField
        label="Nombre"
        name="name"
        defaultValue={penalty?.name}
        required
        autoFocus
        minLength={PENALTY_NAME_MIN}
        maxLength={PENALTY_NAME_MAX}
        error={failure?.fieldErrors.name}
      />
      <TextField
        label="Descripción (opcional)"
        name="description"
        maxLength={PENALTY_DESCRIPTION_MAX}
        defaultValue={penalty?.description ?? ''}
        error={failure?.fieldErrors.description}
      />
      {note ? <p className="text-xs text-ink/60">{note}</p> : null}
      <FormButtons pending={pending} submitLabel={submitLabel} onCancel={onCancel} />
    </form>
  );
}

function FormButtons({
  pending,
  submitLabel,
  onCancel,
}: {
  pending: boolean;
  submitLabel: string;
  onCancel: () => void;
}) {
  return (
    <div className="flex justify-end gap-2">
      <button type="button" className={buttonSecondary} onClick={onCancel}>
        Cancelar
      </button>
      <button type="submit" className={buttonPrimary} disabled={pending}>
        {pending ? 'Un momento…' : submitLabel}
      </button>
    </div>
  );
}

// ── Reglas ──────────────────────────────────────────────────────────────────────────────────

/** Reglas que deciden cuándo le toca una penitencia a quien no llega a su meta. */
export function PenaltyRulesSection({
  familyId,
  canManage,
}: {
  familyId: string;
  canManage: boolean;
}) {
  const rules = useQuery(penaltyRulesQuery(familyId));
  // Para elegir la penitencia fija de una regla.
  const catalog = useQuery(penaltyCatalogQuery(familyId));
  const penalties = catalog.data ?? [];

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-bold">Reglas</h2>
        <p className="text-sm text-ink/70">
          Al cerrar cada periodo, a quien no llegó a su meta le toca una penitencia si cumple alguna
          regla activa. Los cambios cuentan desde el próximo cierre.
        </p>
      </div>
      {rules.isPending ? (
        <div className="h-32 animate-pulse rounded-2xl bg-white/70" aria-busy />
      ) : rules.isError ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-ink/75 shadow-sm">
          No se pudieron cargar las reglas. Inténtalo en un momento.
        </p>
      ) : rules.data.length === 0 ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-ink/75 shadow-sm">
          No hay reglas: no le tocará ninguna penitencia a nadie.
        </p>
      ) : (
        <ul className={`${card} divide-y divide-ink/5`}>
          {rules.data.map((rule) => (
            <RuleRow
              key={rule.id}
              familyId={familyId}
              rule={rule}
              penalties={penalties}
              canManage={canManage}
            />
          ))}
        </ul>
      )}
      {canManage ? <NewRuleForm familyId={familyId} penalties={penalties} /> : null}
    </section>
  );
}

function RuleRow({
  familyId,
  rule,
  penalties,
  canManage,
}: {
  familyId: string;
  rule: PenaltyRule;
  penalties: readonly Penalty[];
  canManage: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const apply = useApplyRuleResult(familyId);
  const toggle = useMutation({
    mutationFn: () => updatePenaltyRule(api, familyId, rule.id, { active: !rule.active }),
    onSuccess: apply,
  });
  const failure = failureOf(toggle);
  const penalty = describeRulePenalty(rule);

  if (editing) {
    return (
      <li className="py-3">
        <RuleEditor
          familyId={familyId}
          rule={rule}
          penalties={penalties}
          onDone={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li className={`py-3 ${rule.active ? '' : 'opacity-70'}`}>
      <p className="font-semibold">{rule.name}</p>
      <p className="text-sm text-ink/80">{describeRuleTrigger(rule)}</p>
      <p className={`text-sm ${penalty.warning ? 'font-semibold text-coral' : 'text-ink/70'}`}>
        Penitencia: {penalty.text}
      </p>
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-3">
        <p className="text-xs text-ink/60">{rule.active ? null : 'Desactivada'}</p>
        {canManage ? (
          <div className="ml-auto flex gap-1">
            {rule.active ? (
              <button type="button" className={buttonSmall} onClick={() => setEditing(true)}>
                Editar
              </button>
            ) : null}
            <button
              type="button"
              className={buttonSmall}
              disabled={toggle.isPending}
              onClick={() => toggle.mutate()}
            >
              {rule.active ? 'Desactivar' : 'Reactivar'}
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

function RuleEditor({
  familyId,
  rule,
  penalties,
  onDone,
}: {
  familyId: string;
  rule: PenaltyRule;
  penalties: readonly Penalty[];
  onDone: () => void;
}) {
  const apply = useApplyRuleResult(familyId);
  const save = useMutation({
    mutationFn: (form: FormData) =>
      updatePenaltyRule(api, familyId, rule.id, ruleChanges(rule, form)),
    onSuccess: async (result) => {
      await apply(result);
      if (result.ok) onDone();
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (Object.keys(ruleChanges(rule, form)).length === 0) return onDone();
    save.mutate(form);
  }

  return (
    <RuleForm
      rule={rule}
      penalties={penalties}
      failure={failureOf(save)}
      pending={save.isPending}
      submitLabel="Guardar"
      onSubmit={submit}
      onCancel={onDone}
    />
  );
}

function NewRuleForm({ familyId, penalties }: { familyId: string; penalties: readonly Penalty[] }) {
  const [open, setOpen] = useState(false);
  const apply = useApplyRuleResult(familyId);
  const add = useMutation({
    mutationFn: (form: FormData) => createPenaltyRule(api, familyId, readRuleForm(form)),
    onSuccess: async (result) => {
      await apply(result);
      if (result.ok) setOpen(false);
    },
  });

  if (!open) {
    return (
      <button
        type="button"
        className={addButton}
        onClick={() => {
          add.reset();
          setOpen(true);
        }}
      >
        + Nueva regla
      </button>
    );
  }

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <h3 className="mb-3 font-bold">Nueva regla</h3>
      <RuleForm
        penalties={penalties}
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

const modeOptions = (Object.keys(RULE_MODE_LABELS) as RuleMode[]).map((value) => ({
  value,
  label: RULE_MODE_LABELS[value],
}));

function RuleForm({
  rule,
  penalties,
  failure,
  pending,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  rule?: PenaltyRule;
  penalties: readonly Penalty[];
  failure: FormFailure | null;
  pending: boolean;
  submitLabel: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  // La ventana solo tiene sentido en modo `window`: el campo aparece y desaparece con el modo.
  const [mode, setMode] = useState<RuleMode>(rule?.mode ?? 'consecutive');
  const current = rule?.penalty ?? null;
  const penaltyOptions = [
    { value: '', label: 'Una al azar entre las activas' },
    ...penalties
      .filter((penalty) => penalty.active || penalty.id === current?.id)
      .map((penalty) => ({
        value: penalty.id,
        label: penalty.active ? penalty.name : `${penalty.name} (retirada)`,
      })),
  ];

  return (
    <form className="space-y-3" onSubmit={onSubmit} noValidate>
      {failure ? <FormAlert>{failure.message}</FormAlert> : null}
      <TextField
        label="Nombre"
        name="name"
        defaultValue={rule?.name}
        required
        autoFocus
        minLength={RULE_NAME_MIN}
        maxLength={RULE_NAME_MAX}
        placeholder="Dos semanas seguidas"
        error={failure?.fieldErrors.name}
      />
      <SelectField
        label="Cuándo cuenta"
        name="mode"
        value={mode}
        onChange={(event) => setMode(event.target.value === 'window' ? 'window' : 'consecutive')}
        options={modeOptions}
        error={failure?.fieldErrors.mode}
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Periodos sin llegar a la meta"
          name="missesRequired"
          type="number"
          inputMode="numeric"
          required
          min={MISSES_MIN}
          max={MISSES_MAX}
          defaultValue={rule?.missesRequired ?? 2}
          error={failure?.fieldErrors.missesRequired}
          hint={`De ${MISSES_MIN} a ${MISSES_MAX}.`}
        />
        {mode === 'window' ? (
          <TextField
            label="De los últimos…"
            name="windowPeriods"
            type="number"
            inputMode="numeric"
            required
            min={WINDOW_MIN}
            max={WINDOW_MAX}
            defaultValue={rule?.windowPeriods ?? 4}
            error={failure?.fieldErrors.windowPeriods}
            hint="Periodos; al menos tantos como los de la izquierda."
          />
        ) : null}
      </div>
      <SelectField
        label="Penitencia"
        name="penaltyId"
        defaultValue={current?.id ?? ''}
        options={penaltyOptions}
        error={failure?.fieldErrors.penaltyId}
      />
      <FormButtons pending={pending} submitLabel={submitLabel} onCancel={onCancel} />
    </form>
  );
}
