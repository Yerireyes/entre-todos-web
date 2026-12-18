import { useMutation } from '@tanstack/react-query';
import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import type { FormEvent } from 'react';
import { FormCard, FormAlert, SubmitButton, TextField } from '../components/form';
import { GoogleSignIn } from '../components/google-sign-in';
import { GOOGLE_CLIENT_ID } from '../lib/auth/google';
import { safeRedirect } from '../lib/auth/redirect';
import { formatWait, useRetryWait, visibleFailure } from '../lib/auth/retry-wait';
import type { LoginInput } from '../lib/auth/session';

interface LoginSearch {
  /** Ruta a la que volver después de entrar. */
  redirect?: string;
}

export const Route = createFileRoute('/login')({
  validateSearch: (search): LoginSearch =>
    typeof search.redirect === 'string' ? { redirect: search.redirect } : {},
  beforeLoad: async ({ context, search }) => {
    const { status } = await context.session.ready();
    if (status === 'authenticated') throw redirect({ href: safeRedirect(search.redirect) });
  },
  component: LoginPage,
});

function LoginPage() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = useNavigate();

  const wait = useRetryWait();

  const login = useMutation({
    mutationFn: (input: LoginInput) => session.login(input),
    onSuccess: async (result) => {
      if (result.ok) await goBack();
      else if (result.error.retryAfterSeconds) wait.block(result.error.retryAfterSeconds);
    },
  });
  const failure = visibleFailure(login.data, wait.remaining);
  // Una cuenta creada con Google no tiene contraseña: el login con contraseña le da 401.
  const suggestGoogle =
    GOOGLE_CLIENT_ID !== '' &&
    failure !== null &&
    failure.retryAfterSeconds === undefined &&
    Object.keys(failure.fieldErrors).length === 0;
  const goBack = () => navigate({ href: safeRedirect(search.redirect) });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Durante la espera tampoco se envía con Enter.
    if (wait.remaining > 0) return;
    const form = new FormData(event.currentTarget);
    login.mutate({ email: String(form.get('email')), password: String(form.get('password')) });
  }

  return (
    <FormCard
      title="Entrar"
      subtitle={
        GOOGLE_CLIENT_ID
          ? 'Con tu cuenta de Google o con el correo y la contraseña de tu cuenta.'
          : 'Usa el correo y la contraseña de tu cuenta.'
      }
    >
      <GoogleSignIn session={session} context="signin" onSignedIn={goBack} />
      <form className="mt-6 space-y-4" onSubmit={submit} noValidate>
        {failure ? (
          <FormAlert>
            {failure.message}
            {suggestGoogle ? ' ¿Creaste la cuenta con Google? Entonces entra con su botón.' : null}
          </FormAlert>
        ) : null}
        {login.isError ? (
          <FormAlert>No hay conexión con el servidor. Inténtalo de nuevo.</FormAlert>
        ) : null}
        <TextField
          label="Correo"
          name="email"
          type="email"
          autoComplete="email"
          required
          autoFocus
          error={failure?.fieldErrors.email}
        />
        <TextField
          label="Contraseña"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          error={failure?.fieldErrors.password}
        />
        <SubmitButton pending={login.isPending} disabled={wait.remaining > 0}>
          {wait.remaining > 0 ? `Espera ${formatWait(wait.remaining)}` : 'Entrar'}
        </SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-ink/75">
        ¿No tienes cuenta?{' '}
        <Link to="/registro" search={search} className="font-bold text-brand-700 hover:underline">
          Crea una
        </Link>
      </p>
    </FormCard>
  );
}
