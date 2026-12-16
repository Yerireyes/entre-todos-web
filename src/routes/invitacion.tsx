import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useState, type ReactNode } from 'react';
import { FormAlert, FormCard, SubmitButton } from '../components/form';
import { api } from '../lib/api/client';
import type { ApiErrorCode } from '../lib/api/errors';
import { familyQuery, invitePreviewQuery } from '../lib/api/queries';
import { useSession } from '../lib/auth/use-session';
import {
  INVITE_PATH,
  acceptInvite,
  clearInviteToken,
  formatInviteExpiry,
  resolveInviteToken,
} from '../lib/families/invites';

/**
 * Página pública que abre un enlace `/invitacion#<token>`. Muestra a qué familia invita y, con
 * sesión, la acepta; sin sesión, manda al registro o al login y vuelve aquí.
 */
export const Route = createFileRoute('/invitacion')({
  beforeLoad: async ({ context }) => {
    await context.session.ready();
  },
  component: InvitePage,
});

/** `sessionStorage` puede no existir o lanzar (p. ej. con el almacenamiento bloqueado). */
function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Qué hacer después de cada error que puede dar una invitación. */
const NEXT_STEP: Partial<Record<ApiErrorCode, string>> = {
  invite_not_found: 'Pide a quien administra la familia que te envíe un enlace nuevo.',
  invite_expired: 'Pide a quien administra la familia que te envíe otra.',
  invite_already_used: 'Si ese perfil es el tuyo, ya lo tienes en tus familias.',
  already_member: 'Puedes verla en tus familias.',
};

/**
 * Token de la invitación abierta. Abrir otro enlace estando ya en `/invitacion` solo cambia el
 * fragmento y no recarga la página, así que también se escucha `hashchange`. En cuanto se lee
 * (y queda guardado), se quita de la barra de direcciones y del historial.
 */
function useInviteToken(): string | null {
  const [token, setToken] = useState(() => resolveInviteToken(window.location.hash, tabStorage()));

  useEffect(() => {
    function stripHash() {
      if (window.location.hash) {
        window.history.replaceState(window.history.state, '', INVITE_PATH);
      }
    }
    function onHashChange() {
      const next = resolveInviteToken(window.location.hash, tabStorage());
      if (next) setToken(next);
      stripHash();
    }
    stripHash();
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return token;
}

function InvitePage() {
  const token = useInviteToken();

  if (!token) {
    return (
      <Notice title="Falta la invitación">
        <p>Abre el enlace completo que te enviaron: lo que va después de «#» es la invitación.</p>
      </Notice>
    );
  }
  // Con `key`, otra invitación empieza de cero (sin el resultado de aceptar la anterior).
  return <InviteDetails key={token} token={token} />;
}

function InviteDetails({ token }: { token: string }) {
  const { status, user } = useSession();
  const preview = useQuery(invitePreviewQuery(token));
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const accept = useMutation({
    mutationFn: () => acceptInvite(api, token),
    onSuccess: async (result) => {
      if (!result.ok) return;
      clearInviteToken(tabStorage());
      queryClient.setQueryData(familyQuery(result.family.id).queryKey, result.family);
      await queryClient.invalidateQueries({ queryKey: ['families', 'mine'] });
      await navigate({
        to: '/familias/$familyId',
        params: { familyId: result.family.id },
        replace: true,
      });
    },
  });

  if (preview.isPending) {
    return <Notice title="Invitación">Cargando la invitación…</Notice>;
  }
  if (preview.isError) {
    return (
      <Notice title="Invitación">
        <FormAlert>No hay conexión con el servidor. Inténtalo de nuevo.</FormAlert>
      </Notice>
    );
  }
  if (!preview.data.ok) {
    return <InviteFailure failure={preview.data.error} signedIn={status === 'authenticated'} />;
  }

  const { familyName, memberDisplayName, expiresAt } = preview.data.preview;
  const acceptFailure = accept.data?.ok === false ? accept.data.error : null;

  return (
    <FormCard
      title={`Te invitan a ${familyName}`}
      subtitle={
        <>
          Como <strong>{memberDisplayName}</strong>. Al aceptar, ese perfil pasa a ser tuyo y
          conserva todo su historial.
        </>
      }
    >
      <p className="mt-4 text-xs text-ink/60">Caduca el {formatInviteExpiry(expiresAt)}.</p>

      {status === 'authenticated' && user ? (
        <div className="mt-6 space-y-4">
          {acceptFailure ? (
            <div className="space-y-2">
              <FormAlert>{acceptFailure.message}</FormAlert>
              {acceptFailure.code && NEXT_STEP[acceptFailure.code] ? (
                <p className="text-sm text-ink/75">{NEXT_STEP[acceptFailure.code]}</p>
              ) : null}
            </div>
          ) : null}
          {accept.isError ? (
            <FormAlert>No hay conexión con el servidor. Inténtalo de nuevo.</FormAlert>
          ) : null}
          <p className="text-sm text-ink/75">
            Entraste como <strong>{user.name}</strong>.
          </p>
          {acceptFailure?.code === 'already_member' ||
          acceptFailure?.code === 'invite_already_used' ? (
            <FamiliesLink />
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                accept.mutate();
              }}
            >
              <SubmitButton pending={accept.isPending}>Aceptar invitación</SubmitButton>
            </form>
          )}
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          <p className="text-sm text-ink/75">Para aceptarla, crea tu cuenta o entra con la tuya.</p>
          <Link
            to="/registro"
            search={{ redirect: INVITE_PATH }}
            className="block w-full rounded-xl bg-brand-700 py-2.5 text-center font-bold text-white transition hover:bg-brand-900"
          >
            Crear cuenta
          </Link>
          <Link
            to="/login"
            search={{ redirect: INVITE_PATH }}
            className="block w-full rounded-xl py-2.5 text-center font-bold text-brand-700 transition hover:bg-brand-50"
          >
            Ya tengo cuenta
          </Link>
        </div>
      )}
    </FormCard>
  );
}

function InviteFailure({
  failure,
  signedIn,
}: {
  failure: { message: string; code?: ApiErrorCode | undefined };
  signedIn: boolean;
}) {
  const nextStep = failure.code ? NEXT_STEP[failure.code] : undefined;
  return (
    <Notice title="No se puede usar esta invitación">
      <FormAlert>{failure.message}</FormAlert>
      {nextStep ? <p className="mt-3">{nextStep}</p> : null}
      {signedIn ? <FamiliesLink /> : null}
    </Notice>
  );
}

function FamiliesLink() {
  return (
    <Link
      to="/inicio"
      className="mt-4 inline-block font-bold text-brand-700 hover:underline"
      replace
    >
      Ir a tus familias
    </Link>
  );
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <FormCard title={title} subtitle="Entre Todos · invitación a una familia">
      <div className="mt-4 text-sm text-ink/75">{children}</div>
    </FormCard>
  );
}
