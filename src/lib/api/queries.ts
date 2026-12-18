import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { getFamilyCatalog } from '../catalog/catalog';
import { getFamily, listMyFamilies } from '../families/families';
import { previewInvite } from '../families/invites';
import { listClosedPeriods } from '../periods/closed-periods';
import { listPenalties, type PenaltyFilters } from '../periods/penalties';
import { listPenaltyCatalog, listPenaltyRules } from '../periods/penalty-rules';
import { getCurrentPeriod } from '../periods/periods';
import { listPointAdjustments, type PointAdjustmentFilters } from '../periods/point-adjustments';
import { listTaskLogs, type TaskLogFilters } from '../periods/task-logs';
import { api, type HealthResponse } from './client';
import { ApiResponseError } from './errors';

export const healthQuery = queryOptions({
  queryKey: ['health'],
  queryFn: async (): Promise<HealthResponse> => {
    const { data, error, response } = await api.GET('/api/v1/health');
    if (data) return data;
    // Con 503 la API devuelve el mismo cuerpo, indicando qué dependencia falla.
    if (response.status === 503 && error) return error as unknown as HealthResponse;
    throw new ApiResponseError(response.status);
  },
  refetchInterval: 30_000,
});

export const defaultCatalogQuery = queryOptions({
  queryKey: ['catalog', 'default'],
  queryFn: async () => {
    const { data, response } = await api.GET('/api/v1/catalog/default');
    if (!data) throw new ApiResponseError(response.status);
    return data;
  },
  staleTime: 60 * 60 * 1000,
});

export const myFamiliesQuery = queryOptions({
  queryKey: ['families', 'mine'],
  queryFn: () => listMyFamilies(api),
});

export const familyQuery = (familyId: string) =>
  queryOptions({
    queryKey: ['families', 'detail', familyId],
    queryFn: () => getFamily(api, familyId),
  });

/** Catálogo de tareas de una familia; `null` si no existe o no eres miembro. */
export const familyCatalogQuery = (familyId: string) =>
  queryOptions({
    queryKey: ['families', 'catalog', familyId],
    queryFn: () => getFamilyCatalog(api, familyId),
  });

/** Progreso del periodo en curso de una familia; `null` si no existe o no eres miembro. */
export const currentPeriodQuery = (familyId: string) =>
  queryOptions({
    queryKey: ['families', 'period', familyId],
    queryFn: () => getCurrentPeriod(api, familyId),
  });

/** Periodos cerrados de una familia, del más reciente al más antiguo («Cargar más»). */
export const closedPeriodsQuery = (familyId: string) =>
  infiniteQueryOptions({
    queryKey: ['families', 'periods', familyId, 'closed'],
    queryFn: ({ pageParam }) => listClosedPeriods(api, familyId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

/** Historial de registros de una familia, paginado por cursor («Cargar más»). */
export const taskLogsQuery = (familyId: string, filters: TaskLogFilters) =>
  infiniteQueryOptions({
    queryKey: ['families', 'task-logs', familyId, 'list', filters],
    queryFn: ({ pageParam }) => listTaskLogs(api, familyId, filters, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

/** Registros por aprobar (hasta 100), para avisar a los adultos de que hay algo que revisar. */
export const pendingTaskLogsQuery = (familyId: string) =>
  queryOptions({
    queryKey: ['families', 'task-logs', familyId, 'pending'],
    queryFn: () => listTaskLogs(api, familyId, { status: 'pending' }, undefined, 100),
  });

/** Penitencias de una familia, paginadas por cursor («Cargar más»). */
export const penaltiesQuery = (familyId: string, filters: PenaltyFilters) =>
  infiniteQueryOptions({
    queryKey: ['families', 'penalties', familyId, 'list', filters],
    queryFn: ({ pageParam }) => listPenalties(api, familyId, filters, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

/** Penitencias por cumplir de un miembro (hasta 100), para recordárselas en la familia. */
export const memberPendingPenaltiesQuery = (familyId: string, memberId: string) =>
  queryOptions({
    queryKey: ['families', 'penalties', familyId, 'pending', memberId],
    queryFn: () => listPenalties(api, familyId, { status: 'pending', memberId }, undefined, 100),
  });

/** Catálogo de penitencias de una familia (activas e inactivas). */
export const penaltyCatalogQuery = (familyId: string) =>
  queryOptions({
    queryKey: ['families', 'penalty-catalog', familyId],
    queryFn: () => listPenaltyCatalog(api, familyId),
  });

/** Reglas que deciden cuándo toca una penitencia. */
export const penaltyRulesQuery = (familyId: string) =>
  queryOptions({
    queryKey: ['families', 'penalty-rules', familyId],
    queryFn: () => listPenaltyRules(api, familyId),
  });

/** Bonos y descuentos de una familia, paginados por cursor («Cargar más»). */
export const pointAdjustmentsQuery = (familyId: string, filters: PointAdjustmentFilters) =>
  infiniteQueryOptions({
    queryKey: ['families', 'point-adjustments', familyId, 'list', filters],
    queryFn: ({ pageParam }) => listPointAdjustments(api, familyId, filters, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

/** Vista previa de una invitación; un error de la API llega como resultado, no se reintenta. */
export const invitePreviewQuery = (token: string) =>
  queryOptions({
    queryKey: ['invites', 'preview', token],
    queryFn: () => previewInvite(api, token),
    staleTime: 5 * 60 * 1000,
  });
