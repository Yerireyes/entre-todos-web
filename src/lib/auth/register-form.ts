import type { RegisterInput } from './session';

/**
 * Lee el formulario de registro. El nombre va sin los espacios de los extremos, como lo guarda
 * la API; la contraseña se envía tal cual.
 */
export function readRegisterForm(form: FormData): RegisterInput {
  return {
    name: String(form.get('name') ?? '').trim(),
    email: String(form.get('email') ?? ''),
    password: String(form.get('password') ?? ''),
  };
}
