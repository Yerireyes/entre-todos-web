import { useMutation } from '@tanstack/react-query';
import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import type { FormEvent } from 'react';
import { FormCard, FormAlert, SubmitButton, TextField } from '../components/form';
import { GoogleSignIn } from '../components/google-sign-in';
import { safeRedirect } from '../lib/auth/redirect';
import { readRegisterForm } from '../lib/auth/register-form';
import { formatWait, useRetryWait, visibleFailure } from '../lib/auth/retry-wait';
import type { RegisterInput } from '../lib/auth/session';
import { PERSON_NAME_HINT, PERSON_NAME_MAX, PERSON_NAME_MIN } from '../lib/families/families';

/** Coincide con la regla de la API; si no, la API responde el error y se muestra igual. */
const PASSWORD_MIN_LENGTH = 8;

interface RegisterSearch {
  redirect?: string;
}

export const Route = createFileRoute('/registro')({
  validateSearch: (search): RegisterSearch =>
    typeof search.redirect === 'string' ? { redirect: search.redirect } : {},
  beforeLoad: async ({ context, search }) => {
    const { status } = await context.session.ready();
    if (status === 'authenticated') throw redirect({ href: safeRedirect(search.redirect) });
  },
  component: RegisterPage,
});

function RegisterPage() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = useNavigate();

  const wait = useRetryWait();

  const register = useMutation({
    mutationFn: (input: RegisterInput) => session.register(input),
    onSuccess: async (result) => {
      if (result.ok) await goBack();
      else if (result.error.retryAfterSeconds) wait.block(result.error.retryAfterSeconds);
    },
  });
  const failure = visibleFailure(register.data, wait.remaining);
  const goBack = () => navigate({ href: safeRedirect(search.redirect) });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Durante la espera tampoco se envía con Enter.
    if (wait.remaining > 0) return;
    register.mutate(readRegisterForm(new FormData(event.currentTarget)));
  }

  return (
    <FormCard
      title="Crea tu cuenta"
      subtitle="Después podrás crear tu familia o unirte a una con una invitación."
    >
      <GoogleSignIn session={session} context="signup" onSignedIn={goBack} />
      <form className="mt-6 space-y-4" onSubmit={submit} noValidate>
        {failure ? <FormAlert>{failure.message}</FormAlert> : null}
        {register.isError ? (
          <FormAlert>No hay conexión con el servidor. Inténtalo de nuevo.</FormAlert>
        ) : null}
        <TextField
          label="Tu nombre"
          name="name"
          autoComplete="name"
          required
          autoFocus
          minLength={PERSON_NAME_MIN}
          maxLength={PERSON_NAME_MAX}
          error={failure?.fieldErrors.name}
          hint={`${PERSON_NAME_HINT} Así te verá tu familia.`}
        />
        <TextField
          label="Correo"
          name="email"
          type="email"
          autoComplete="email"
          required
          error={failure?.fieldErrors.email}
        />
        <TextField
          label="Contraseña"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          error={failure?.fieldErrors.password}
          hint={`Al menos ${PASSWORD_MIN_LENGTH} caracteres.`}
        />
        <SubmitButton pending={register.isPending} disabled={wait.remaining > 0}>
          {wait.remaining > 0 ? `Espera ${formatWait(wait.remaining)}` : 'Crear cuenta'}
        </SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-ink/75">
        ¿Ya tienes cuenta?{' '}
        <Link to="/login" search={search} className="font-bold text-brand-700 hover:underline">
          Entra
        </Link>
      </p>
    </FormCard>
  );
}
