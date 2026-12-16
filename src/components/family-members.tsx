import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api/client';
import type { FormFailure } from '../lib/api/errors';
import {
  PERSON_NAME_HINT,
  PERSON_NAME_MAX,
  PERSON_NAME_MIN,
  ROLE_LABELS,
  addMember,
  assignableRoles,
  memberChanges,
  readNewMemberForm,
  updateMember,
  type CreateMemberInput,
  type FamilyMember,
  type UpdateMemberInput,
} from '../lib/families/families';
import {
  canInvite,
  createInvite,
  formatInviteExpiry,
  inviteLink,
  type MemberInvite,
} from '../lib/families/invites';
import { FormAlert, SelectField, TextField, buttonPrimary, buttonSecondary } from './form';

/** Tras cualquier cambio se recargan la familia y la lista de familias (el rol propio puede cambiar). */
function useRefreshFamilies() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['families'] });
}

function roleOptions(roles: readonly FamilyMember['role'][]) {
  return roles.map((role) => ({ value: role, label: ROLE_LABELS[role] }));
}

function failureOf(mutation: {
  data?: { ok: true } | { ok: false; error: FormFailure } | undefined;
  isError: boolean;
}): FormFailure | null {
  if (mutation.isError) {
    return { message: 'No hay conexión con el servidor. Inténtalo de nuevo.', fieldErrors: {} };
  }
  return mutation.data?.ok === false ? mutation.data.error : null;
}

export function MemberCard({
  familyId,
  familyName,
  member,
  canManage,
}: {
  familyId: string;
  familyName: string;
  member: FamilyMember;
  canManage: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const refresh = useRefreshFamilies();

  const invite = useMutation({
    mutationFn: () => createInvite(api, familyId, member.id),
    onSuccess: async (result) => {
      // Si ya tiene cuenta o se dio de baja en otra sesión, la ficha está desactualizada.
      if (!result.ok && result.error.code !== 'not_family_admin') await refresh();
    },
  });
  const inviteFailure = failureOf(invite);

  const toggleActive = useMutation({
    mutationFn: () => updateMember(api, familyId, member.id, { active: !member.active }),
    onSuccess: async (result) => {
      // Un miembro que ya no es de la familia (404) también se resuelve recargándola.
      if (result.ok || result.error.code === 'member_not_found') await refresh();
    },
  });
  const failure = failureOf(toggleActive);

  // El error de una acción se borra al empezar otra (o al cerrarlo): si no, se quedaba a la
  // vista hasta recargar. Un enlace de invitación ya generado se conserva.
  function clearErrors() {
    if (invite.isError || invite.data?.ok === false) invite.reset();
    toggleActive.reset();
  }

  if (editing) {
    return (
      <li className="rounded-2xl bg-white p-4 shadow-sm">
        <MemberEditor familyId={familyId} member={member} onDone={() => setEditing(false)} />
      </li>
    );
  }

  return (
    <li className={`rounded-2xl bg-white p-4 shadow-sm ${member.active ? '' : 'opacity-70'}`}>
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-100 text-lg font-extrabold text-brand-900"
          style={member.color ? { backgroundColor: member.color } : undefined}
        >
          {member.displayName.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">
            {member.displayName}
            {member.isMe ? <span className="font-semibold text-ink/60"> (tú)</span> : null}
          </p>
          <p className="text-sm text-ink/70">
            {ROLE_LABELS[member.role]} · capacidad {member.capacityPercent}%
            {member.targetPoints === null ? '' : ` · meta ${member.targetPoints}`}
            {member.hasAccount ? '' : ' · sin cuenta'}
          </p>
        </div>
      </div>
      {invite.data?.ok ? (
        <InvitePanel
          invite={invite.data.invite}
          familyName={familyName}
          memberName={member.displayName}
          onClose={() => invite.reset()}
        />
      ) : null}
      {canManage ? (
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          {canInvite(member) && !invite.data?.ok ? (
            <button
              type="button"
              className={buttonSecondary}
              disabled={invite.isPending}
              onClick={() => {
                clearErrors();
                invite.mutate();
              }}
            >
              {invite.isPending ? 'Generando…' : 'Invitar'}
            </button>
          ) : null}
          {member.active ? (
            <button
              type="button"
              className={buttonSecondary}
              onClick={() => {
                clearErrors();
                setEditing(true);
              }}
            >
              Editar
            </button>
          ) : null}
          <button
            type="button"
            className={buttonSecondary}
            disabled={toggleActive.isPending}
            onClick={() => {
              clearErrors();
              toggleActive.mutate();
            }}
          >
            {member.active ? 'Dar de baja' : 'Reactivar'}
          </button>
        </div>
      ) : null}
      {(failure ?? inviteFailure) ? (
        <div className="mt-3 space-y-1">
          <FormAlert>{(failure ?? inviteFailure)?.message}</FormAlert>
          <div className="text-right">
            <button
              type="button"
              className="text-xs font-bold text-ink/60 hover:underline"
              onClick={clearErrors}
            >
              Cerrar aviso
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/**
 * Enlace de una invitación recién creada. El token no se puede volver a consultar: si se
 * pierde, se genera otro (y el anterior deja de valer).
 */
function InvitePanel({
  invite,
  familyName,
  memberName,
  onClose,
}: {
  invite: MemberInvite;
  familyName: string;
  memberName: string;
  onClose: () => void;
}) {
  const link = inviteLink(window.location.origin, invite.token);
  const [copied, setCopied] = useState<boolean | null>(null);
  const canShare = typeof navigator.share === 'function';

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function share() {
    try {
      await navigator.share({
        title: 'Entre Todos',
        text: `${memberName}, te invito a unirte a ${familyName} en Entre Todos.`,
        url: link,
      });
    } catch {
      // Cancelar el menú de compartir también lanza: no es un error que mostrar.
    }
  }

  return (
    <div className="mt-3 space-y-2 rounded-xl bg-brand-50 p-3">
      <p className="text-sm font-semibold">
        Envía este enlace a {memberName} para que entre con su propia cuenta.
      </p>
      <input
        readOnly
        value={link}
        aria-label="Enlace de invitación"
        onFocus={(event) => event.currentTarget.select()}
        className="w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 font-mono text-xs"
      />
      <p className="text-xs text-ink/70">
        Caduca el {formatInviteExpiry(invite.expiresAt)}. Solo se muestra ahora: si lo pierdes,
        genera otro y el anterior dejará de valer.
      </p>
      {copied === false ? (
        <p className="text-xs font-semibold text-coral">
          No se pudo copiar: selecciona el enlace y cópialo a mano.
        </p>
      ) : null}
      {/* Más compacto que el resto: los tres botones caben en una línea en un móvil. */}
      <div className="flex flex-wrap justify-end gap-1 [&>button]:px-3">
        <button type="button" className={buttonSecondary} onClick={onClose}>
          Cerrar
        </button>
        {canShare ? (
          <button type="button" className={buttonSecondary} onClick={share}>
            Compartir
          </button>
        ) : null}
        <button type="button" className={buttonPrimary} onClick={copy}>
          {copied ? 'Copiado ✓' : 'Copiar enlace'}
        </button>
      </div>
    </div>
  );
}

function MemberEditor({
  familyId,
  member,
  onDone,
}: {
  familyId: string;
  member: FamilyMember;
  onDone: () => void;
}) {
  const refresh = useRefreshFamilies();
  // Sin color, el selector no envía nada hasta que se elige uno (si no, mandaría #000000).
  const [colorTouched, setColorTouched] = useState(false);
  // «Quitar el color»: se envía vacío y la API lo guarda como `null`.
  const [colorCleared, setColorCleared] = useState(false);
  const hasColor = (member.color !== null || colorTouched) && !colorCleared;

  const save = useMutation({
    mutationFn: (changes: UpdateMemberInput) => updateMember(api, familyId, member.id, changes),
    onSuccess: async (result) => {
      if (result.ok) {
        await refresh();
        onDone();
      } else if (result.error.code === 'member_not_found') {
        await refresh();
      }
    },
  });
  const failure = failureOf(save);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const changes = memberChanges(member, new FormData(event.currentTarget));
    if (Object.keys(changes).length === 0) return onDone();
    save.mutate(changes);
  }

  return (
    <form className="space-y-3" onSubmit={submit} noValidate>
      {failure ? <FormAlert>{failure.message}</FormAlert> : null}
      <TextField
        label="Nombre"
        name="displayName"
        defaultValue={member.displayName}
        required
        autoFocus
        minLength={PERSON_NAME_MIN}
        maxLength={PERSON_NAME_MAX}
        error={failure?.fieldErrors.displayName}
        hint={PERSON_NAME_HINT}
      />
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Rol"
          name="role"
          defaultValue={member.role}
          options={roleOptions(assignableRoles(member))}
          error={failure?.fieldErrors.role}
          hint={member.hasAccount ? undefined : 'Admin solo con cuenta en la app.'}
        />
        <TextField
          label="Capacidad (%)"
          name="capacityPercent"
          type="number"
          inputMode="numeric"
          min={0}
          max={200}
          defaultValue={member.capacityPercent}
          error={failure?.fieldErrors.capacityPercent}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Meta propia (opcional)"
          name="targetPoints"
          type="number"
          inputMode="numeric"
          min={0}
          defaultValue={member.targetPoints ?? ''}
          error={failure?.fieldErrors.targetPoints}
          hint="Vacía: su parte de la meta común."
        />
        {colorCleared ? (
          <div>
            <p className="block text-sm font-semibold">Color</p>
            <input type="hidden" name="color" value="" />
            <p className="mt-1 flex h-10 items-center rounded-xl border border-dashed border-ink/20 px-3 text-sm text-ink/60">
              Sin color
            </p>
            <p className="mt-1 text-xs">
              <button
                type="button"
                className="font-bold text-brand-700 hover:underline"
                onClick={() => {
                  setColorCleared(false);
                  setColorTouched(true);
                }}
              >
                Elegir un color
              </button>
            </p>
          </div>
        ) : (
          <TextField
            label="Color"
            name={hasColor ? 'color' : 'color-sin-elegir'}
            type="color"
            defaultValue={member.color ?? '#2a9d8f'}
            onChange={() => setColorTouched(true)}
            className="[&_input]:h-10 [&_input]:p-1"
            error={failure?.fieldErrors.color}
            hint={
              hasColor ? (
                <button
                  type="button"
                  className="font-bold text-brand-700 hover:underline"
                  onClick={() => setColorCleared(true)}
                >
                  Quitar el color
                </button>
              ) : (
                'Sin elegir: se usa el de la app.'
              )
            }
          />
        )}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonSecondary} onClick={onDone}>
          Cancelar
        </button>
        <button type="submit" className={buttonPrimary} disabled={save.isPending}>
          {save.isPending ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  );
}

/** Alta de un miembro sin cuenta (p. ej. un niño); la API elige su color de la paleta. */
export function AddMemberForm({ familyId }: { familyId: string }) {
  const [open, setOpen] = useState(false);
  const refresh = useRefreshFamilies();

  const add = useMutation({
    mutationFn: (input: CreateMemberInput) => addMember(api, familyId, input),
    onSuccess: async (result) => {
      if (!result.ok) return;
      await refresh();
      setOpen(false);
    },
  });
  const failure = failureOf(add);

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
        + Añadir miembro
      </button>
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    add.mutate(readNewMemberForm(new FormData(event.currentTarget)));
  }

  return (
    <form className="space-y-3 rounded-2xl bg-white p-5 shadow-sm" onSubmit={submit} noValidate>
      <h3 className="font-bold">Añadir miembro</h3>
      <p className="text-sm text-ink/70">
        Para quien no usará la app (por ejemplo, un niño): tú registras sus tareas.
      </p>
      {failure ? <FormAlert>{failure.message}</FormAlert> : null}
      <TextField
        label="Nombre"
        name="displayName"
        required
        autoFocus
        minLength={PERSON_NAME_MIN}
        maxLength={PERSON_NAME_MAX}
        error={failure?.fieldErrors.displayName}
        hint={PERSON_NAME_HINT}
      />
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Rol"
          name="role"
          defaultValue="adult"
          options={roleOptions(['adult', 'child'])}
          error={failure?.fieldErrors.role}
        />
        <TextField
          label="Capacidad (%)"
          name="capacityPercent"
          type="number"
          inputMode="numeric"
          min={0}
          max={200}
          placeholder="Automática"
          error={failure?.fieldErrors.capacityPercent}
          hint="Vacía: 100 un adulto, 40 un menor."
        />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonSecondary} onClick={() => setOpen(false)}>
          Cancelar
        </button>
        <button type="submit" className={buttonPrimary} disabled={add.isPending}>
          {add.isPending ? 'Añadiendo…' : 'Añadir'}
        </button>
      </div>
    </form>
  );
}
