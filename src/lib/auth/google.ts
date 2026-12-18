/**
 * Entrar con Google (Google Identity Services, flujo de ID token): el botón de Google entrega un
 * JWT firmado por Google, que se envía a la API (`POST /auth/google`). No hay redirecciones ni
 * secreto de cliente: el ID de cliente es público.
 */

/** ID de cliente OAuth (público). Vacío: el botón no se muestra. */
export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';

const SCRIPT_URL = 'https://accounts.google.com/gsi/client';

/** Lo mínimo de `google.accounts.id` que se usa. */
export interface GoogleAccountsId {
  initialize(config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    ux_mode?: 'popup';
    context?: 'signin' | 'signup' | 'use';
  }): void;
  renderButton(
    parent: HTMLElement,
    options: {
      type?: 'standard';
      theme?: 'outline' | 'filled_blue';
      size?: 'large' | 'medium';
      text?: 'continue_with' | 'signin_with' | 'signup_with';
      shape?: 'pill' | 'rectangular';
      locale?: string;
      width?: number;
    },
  ): void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleAccountsId } };
  }
}

let loading: Promise<GoogleAccountsId> | null = null;

/**
 * Carga el script de Google una sola vez. Si falla (sin red o bloqueado por el navegador), la
 * siguiente llamada lo vuelve a intentar.
 */
export function loadGoogleIdentity(): Promise<GoogleAccountsId> {
  const ready = window.google?.accounts?.id;
  if (ready) return Promise.resolve(ready);
  loading ??= new Promise<GoogleAccountsId>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.addEventListener('load', () => {
      const api = window.google?.accounts?.id;
      if (api) resolve(api);
      else reject(new Error('Google Identity Services no se inicializó'));
    });
    script.addEventListener('error', () =>
      reject(new Error('No se pudo cargar Google Identity Services')),
    );
    document.head.append(script);
  }).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}
