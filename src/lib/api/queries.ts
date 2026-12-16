import { queryOptions } from '@tanstack/react-query';
import { getFamilyCatalog } from '../catalog/catalog';
import { getFamily, listMyFamilies } from '../families/families';
import { previewInvite } from '../families/invites';
import { getCurrentPeriod } from '../periods/periods';
import { api, type HealthResponse } from './client';

export const healthQuery = queryOptions({
  queryKey: ['health'],
  queryFn: async (): Promise<HealthResponse> => {
    const { data, error, response } = await api.GET('/api/v1/health');
    if (data) return data;
    // Con 503 la API devuelve el mismo cuerpo, indicando qué dependencia falla.
    if (response.status === 503 && error) return error as unknown as HealthResponse;
    throw new Error(`API respondió ${response.status}`);
  },
  refetchInterval: 30_000,
});

export const defaultCatalogQuery = queryOptions({
  queryKey: ['catalog', 'default'],
  queryFn: async () => {
    const { data, response } = await api.GET('/api/v1/catalog/default');
    if (!data) throw new Error(`API respondió ${response.status}`);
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

/** Vista previa de una invitación; un error de la API llega como resultado, no se reintenta. */
export const invitePreviewQuery = (token: string) =>
  queryOptions({
    queryKey: ['invites', 'preview', token],
    queryFn: () => previewInvite(api, token),
    staleTime: 5 * 60 * 1000,
  });
