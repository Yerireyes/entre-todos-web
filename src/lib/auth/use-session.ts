import { useSyncExternalStore } from 'react';
import { session } from '../api/client';
import type { SessionSnapshot } from './session';

/** Estado de la sesión, actualizado al entrar, salir o al cambiar en otra pestaña. */
export function useSession(): SessionSnapshot {
  return useSyncExternalStore(session.subscribe, session.getSnapshot);
}
