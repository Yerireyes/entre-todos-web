import { useMutation } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { GOOGLE_CLIENT_ID, loadGoogleIdentity } from '../lib/auth/google';
import { formatWait, useRetryWait, visibleFailure } from '../lib/auth/retry-wait';
import type { Session } from '../lib/auth/session';
import { FormAlert } from './form';

/** Ancho del botón de Google en px: el de la tarjeta de los formularios de entrada. */
const BUTTON_WIDTH = 320;

/**
 * «Continuar con Google» y, debajo, la separación con el formulario de correo. No se muestra si
 * no hay ID de cliente, si el script de Google no carga o si la API no tiene Google configurado.
 */
export function GoogleSignIn({
  session,
  context,
  onSignedIn,
}: {
  session: Session;
  /** Cambia el texto del botón de Google: «Continuar con Google» o «Registrarse con Google». */
  context: 'signin' | 'signup';
  onSignedIn: () => Promise<void>;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const wait = useRetryWait();

  const login = useMutation({
    mutationFn: (idToken: string) => session.loginWithGoogle(idToken),
    onSuccess: async (result) => {
      if (result.ok) await onSignedIn();
      else if (result.error.retryAfterSeconds) wait.block(result.error.retryAfterSeconds);
      else if (result.error.code === 'google_login_unavailable') setStatus('unavailable');
    },
  });
  const failure = visibleFailure(login.data, wait.remaining);

  // Google guarda el callback de `initialize`: con un evento de efecto se lee siempre el estado
  // actual (la espera, si ya está entrando) sin volver a inicializar el botón.
  const onCredential = useEffectEvent((credential: string) => {
    if (wait.remaining > 0 || login.isPending) return;
    login.mutate(credential);
  });

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let cancelled = false;
    loadGoogleIdentity()
      .then((google) => {
        const parent = container.current;
        if (cancelled || !parent) return;
        google.initialize({
          client_id: GOOGLE_CLIENT_ID,
          ux_mode: 'popup',
          context,
          callback: ({ credential }) => {
            if (credential) onCredential(credential);
          },
        });
        parent.replaceChildren();
        google.renderButton(parent, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: context === 'signup' ? 'signup_with' : 'continue_with',
          locale: 'es',
          width: BUTTON_WIDTH,
        });
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('unavailable');
      });
    return () => {
      cancelled = true;
    };
  }, [context]);

  if (!GOOGLE_CLIENT_ID) return null;
  // Sin Google se deja solo el formulario; si la API lo rechazó, se explica una vez.
  if (status === 'unavailable') {
    return failure ? <div className="mt-6">{<FormAlert>{failure.message}</FormAlert>}</div> : null;
  }

  return (
    <div className="mt-6 space-y-3">
      {failure ? <FormAlert>{failure.message}</FormAlert> : null}
      {login.isError ? (
        <FormAlert>No hay conexión con el servidor. Inténtalo de nuevo.</FormAlert>
      ) : null}
      <div
        ref={container}
        aria-busy={status === 'loading' || login.isPending}
        className="flex min-h-11 justify-center"
      />
      <p className="text-center text-xs text-ink/60">
        {login.isPending
          ? 'Entrando…'
          : wait.remaining > 0
            ? `Espera ${formatWait(wait.remaining)} para volver a intentarlo.`
            : 'Si ya tienes cuenta con este correo, al entrar con Google dejarás de usar tu contraseña.'}
      </p>
      <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-widest text-ink/50">
        <span className="h-px flex-1 bg-ink/10" />o con tu correo
        <span className="h-px flex-1 bg-ink/10" />
      </p>
    </div>
  );
}
