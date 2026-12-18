import { describe, expect, it } from 'vitest';
import { ApiResponseError, parseRetryAfter, shouldRetryQuery, toFormFailure } from './errors';

describe('errores de la API', () => {
  it('convierte el cuerpo en mensaje, errores por campo y código', () => {
    expect(
      toFormFailure(
        {
          statusCode: 429,
          code: 'too_many_attempts',
          message: 'Demasiados intentos. Vuelve a intentarlo en 15 minutos.',
        },
        429,
      ),
    ).toEqual({
      message: 'Demasiados intentos. Vuelve a intentarlo en 15 minutos.',
      fieldErrors: {},
      code: 'too_many_attempts',
    });
  });

  it('Retry-After se entiende en segundos o como fecha HTTP', () => {
    const now = Date.parse('2026-12-16T17:00:00Z');
    expect(parseRetryAfter('873', now)).toBe(873);
    expect(parseRetryAfter(' 30 ', now)).toBe(30);
    expect(parseRetryAfter('Wed, 16 Dec 2026 17:01:30 GMT', now)).toBe(90);
    expect(parseRetryAfter('Wed, 16 Dec 2026 16:59:00 GMT', now)).toBe(0);
  });

  it('sin cabecera o con un valor raro no hay espera', () => {
    expect(parseRetryAfter(null, 0)).toBeUndefined();
    expect(parseRetryAfter('', 0)).toBeUndefined();
    expect(parseRetryAfter('pronto', 0)).toBeUndefined();
  });

  it('las consultas solo se reintentan si el fallo es pasajero (5xx o sin red)', () => {
    expect(shouldRetryQuery(0, new ApiResponseError(503))).toBe(true);
    expect(shouldRetryQuery(4, new ApiResponseError(502))).toBe(true);
    expect(shouldRetryQuery(5, new ApiResponseError(503))).toBe(false);
    expect(shouldRetryQuery(0, new TypeError('Failed to fetch'))).toBe(true);
    expect(shouldRetryQuery(0, new ApiResponseError(404))).toBe(false);
    expect(shouldRetryQuery(0, new ApiResponseError(401))).toBe(false);
    expect(shouldRetryQuery(0, new Error('otra cosa'))).toBe(false);
  });
});
