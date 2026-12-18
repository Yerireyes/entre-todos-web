import type { components } from './schema';

/** Forma común de los errores de la API (`statusCode`, `message` en español, `issues` en los 400). */
export type ApiError = components['schemas']['ApiError'];

/** Motivo concreto de un error, cuando la API lo da (p. ej. `last_admin`). */
export type ApiErrorCode = NonNullable<ApiError['code']>;

/** Error de un formulario, listo para mostrar: mensaje general y errores por campo. */
export interface FormFailure {
  message: string;
  fieldErrors: Partial<Record<string, string>>;
  code?: ApiErrorCode;
  /** Segundos a esperar antes de reintentar, tras un 429 (`too_many_attempts`). */
  retryAfterSeconds?: number;
}

/** Respuesta fallida de la API en una consulta; guarda el código para decidir si reintentar. */
export class ApiResponseError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`API respondió ${status}`);
    this.status = status;
    this.name = 'ApiResponseError';
  }
}

/** Reintentos de una consulta mientras la API despierta: unos 30 s con la espera por defecto. */
const QUERY_RETRIES = 5;

/**
 * `retry` de TanStack Query: reintenta solo cuando el fallo puede ser pasajero (5xx o sin red).
 * Un 4xx no cambia al repetirlo.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= QUERY_RETRIES) return false;
  if (error instanceof ApiResponseError) return error.status >= 500;
  return error instanceof TypeError;
}

/** Convierte el cuerpo `ApiError` de una respuesta fallida en mensajes para el formulario. */
export function toFormFailure(error: unknown, status: number): FormFailure {
  const body = (error ?? {}) as Partial<ApiError>;
  const fieldErrors: FormFailure['fieldErrors'] = {};
  for (const issue of body.issues ?? []) fieldErrors[issue.path] ??= issue.message;

  const message =
    typeof body.message === 'string'
      ? body.message
      : status >= 500
        ? 'El servidor no responde. Inténtalo en un momento.'
        : 'No se pudo completar. Inténtalo de nuevo.';
  return body.code ? { message, fieldErrors, code: body.code } : { message, fieldErrors };
}

/**
 * Segundos que pide esperar la cabecera `Retry-After`, en cualquiera de sus dos formas: segundos
 * o fecha HTTP. `undefined` si falta o no se entiende.
 */
export function parseRetryAfter(header: string | null, now: number): number | undefined {
  const value = header?.trim();
  if (!value) return undefined;
  if (/^\d+$/.test(value)) return Number(value);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, Math.ceil((date - now) / 1000));
}
