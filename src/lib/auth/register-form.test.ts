import { describe, expect, it } from 'vitest';
import { testPassword } from './fake-api.test-helper';
import { readRegisterForm } from './register-form';

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

describe('formulario de registro', () => {
  it('recorta el nombre y envía la contraseña tal cual', () => {
    const password = ` ${testPassword()} `;
    expect(readRegisterForm(form({ name: '  Ana  ', email: 'ana@example.com', password }))).toEqual(
      { name: 'Ana', email: 'ana@example.com', password },
    );
  });

  it('un campo que falta va vacío, para que la API diga qué falta', () => {
    expect(readRegisterForm(form({}))).toEqual({ name: '', email: '', password: '' });
  });
});
