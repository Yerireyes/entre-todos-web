import { describe, expect, it } from 'vitest';
import { formatWait, secondsLeft, visibleFailure } from './retry-wait';

describe('espera tras demasiados intentos', () => {
  it('la cuenta atrás va en minutos y segundos, o solo en segundos al final', () => {
    expect(formatWait(873)).toBe('14:33');
    expect(formatWait(60)).toBe('1:00');
    expect(formatWait(45)).toBe('45 s');
  });

  it('los segundos que faltan se redondean hacia arriba y nunca son negativos', () => {
    expect(secondsLeft(10_500, 10_000)).toBe(1);
    expect(secondsLeft(70_000, 10_000)).toBe(60);
    expect(secondsLeft(10_000, 12_000)).toBe(0);
  });

  it('el aviso del 429 se ve durante la espera y desaparece al terminar', () => {
    const blocked = {
      ok: false as const,
      error: { message: 'Demasiados intentos', fieldErrors: {}, retryAfterSeconds: 60 },
    };
    const invalid = { ok: false as const, error: { message: 'Datos inválidos', fieldErrors: {} } };

    expect(visibleFailure(blocked, 59)).toBe(blocked.error);
    expect(visibleFailure(blocked, 0)).toBeNull();
    expect(visibleFailure(invalid, 0)).toBe(invalid.error);
    expect(visibleFailure(undefined, 0)).toBeNull();
  });
});
