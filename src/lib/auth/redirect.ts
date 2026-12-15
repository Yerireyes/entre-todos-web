export const HOME_AFTER_LOGIN = '/inicio';

/**
 * Destino tras iniciar sesión. Solo rutas internas: un `?redirect=https://otro-sitio` o
 * `//otro-sitio` no debe poder sacar al usuario de la app (open redirect).
 */
export function safeRedirect(target: unknown): string {
  if (typeof target !== 'string' || !target.startsWith('/') || target.startsWith('//')) {
    return HOME_AFTER_LOGIN;
  }
  if (target.startsWith('/\\') || target.startsWith('/login') || target.startsWith('/registro')) {
    return HOME_AFTER_LOGIN;
  }
  return target;
}
