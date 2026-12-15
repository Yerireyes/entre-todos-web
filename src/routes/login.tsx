import { useMutation } from '@tanstack/react-query';
import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import type { FormEvent } from 'react';
import { AuthCard, FormAlert, SubmitButton, TextField } from '../components/form';
import { safeRedirect } from '../lib/auth/redirect';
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

  const login = useMutation({
    mutationFn: (input: LoginInput) => session.login(input),
    onSuccess: async (result) => {
      if (result.ok) await navigate({ href: safeRedirect(search.redirect) });
    },
  });
  const failure = login.data?.ok === false ? login.data.error : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    login.mutate({ email: String(form.get('email')), password: String(form.get('password')) });
  }

  return (
    <AuthCard title="Entrar" subtitle="Usa el correo y la contraseña de tu cuenta.">
      <form className="mt-6 space-y-4" onSubmit={submit} noValidate>
        {failure ? <FormAlert>{failure.message}</FormAlert> : null}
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
        <SubmitButton pending={login.isPending}>Entrar</SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-ink/75">
        ¿No tienes cuenta?{' '}
        <Link to="/registro" search={search} className="font-bold text-brand-700 hover:underline">
          Crea una
        </Link>
      </p>
    </AuthCard>
  );
}
