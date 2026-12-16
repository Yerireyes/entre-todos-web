import { useCallback, useEffect, useState } from 'react';
import type { AuthFailure, AuthResult } from './session';

/** Tiempo de espera para el botón: «14:33» desde un minuto, «45 s» por debajo. */
export function formatWait(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Segundos que faltan hasta `until` (ms), redondeando hacia arriba; 0 si ya pasó. */
export function secondsLeft(until: number, now: number): number {
  return Math.max(0, Math.ceil((until - now) / 1000));
}

/**
 * Espera tras un 429: `block(segundos)` la empieza y `remaining` cuenta hacia atrás cada segundo
 * hasta 0. Mientras sea mayor que 0 el formulario no se envía.
 */
export function useRetryWait() {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    // Un tic por segundo mientras dure la espera; cada tic programa el siguiente.
    if (until <= now) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [until, now]);

  const block = useCallback((seconds: number) => {
    const start = Date.now();
    setNow(start);
    setUntil(start + seconds * 1000);
  }, []);

  return { remaining: secondsLeft(until, now), block };
}

/**
 * Error que muestra el formulario. El de un 429 se oculta cuando termina la espera: su mensaje
 * («vuelve a intentarlo en 15 minutos») ya no es cierto.
 */
export function visibleFailure(
  result: AuthResult | undefined,
  remaining: number,
): AuthFailure | null {
  if (!result || result.ok) return null;
  if (result.error.retryAfterSeconds !== undefined && remaining === 0) return null;
  return result.error;
}
