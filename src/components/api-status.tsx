import { useQuery } from '@tanstack/react-query';
import { healthQuery } from '../lib/api/queries';

/** Indicador de conexión con la API. */
export function ApiStatus() {
  const health = useQuery(healthQuery);

  const { label, dot } = health.isPending
    ? { label: 'Conectando con la API…', dot: 'bg-white/60 animate-pulse' }
    : health.isError
      ? { label: 'API sin conexión', dot: 'bg-coral' }
      : health.data.status === 'ok'
        ? { label: 'API conectada', dot: 'bg-emerald-300' }
        : {
            label: `API con problemas (BD: ${health.data.checks.database}, Redis: ${health.data.checks.redis})`,
            dot: 'bg-sun',
          };

  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold">
      <span className={`size-2.5 rounded-full ${dot}`} aria-hidden />
      {label}
    </span>
  );
}
