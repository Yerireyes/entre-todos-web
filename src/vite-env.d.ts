/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL base de la API; vacía para usar /api del mismo dominio. */
  readonly VITE_API_URL?: string;
  /** ID de cliente OAuth de Google (público). Sin él no se ofrece entrar con Google. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}
