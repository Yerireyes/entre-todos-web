import type { components } from './schema';

/** Forma común de los errores de la API (`statusCode`, `message` en español, `issues` en los 400). */
export type ApiError = components['schemas']['ApiError'];

/** Error de un formulario, listo para mostrar: mensaje general y errores por campo. */
export interface FormFailure {
  message: string;
  fieldErrors: Partial<Record<string, string>>;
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
  return { message, fieldErrors };
}
