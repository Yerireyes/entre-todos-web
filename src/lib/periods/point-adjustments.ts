import type { Client } from 'openapi-fetch';
import { ApiResponseError, toFormFailure, type FormFailure } from '../api/errors';
import type { components, paths } from '../api/schema';
import type { Family, FamilyMember } from '../families/families';
import { myMember } from './periods';

type Schemas = components['schemas'];
type ApiClient = Client<paths>;

export type PointAdjustment = Schemas['PointAdjustment'];
export type PointAdjustmentPage = Schemas['PointAdjustmentPage'];
export type CreatePointAdjustmentInput = Schemas['CreatePointAdjustmentBody'];

export type PointAdjustmentResult =
  { ok: true; adjustment: PointAdjustment } | { ok: false; error: FormFailure };

/** Filtros del listado; sin ninguno, todos los ajustes de la familia. */
export interface PointAdjustmentFilters {
  /** Los ajustes que recibió ese miembro. */
  memberId?: string | undefined;
}

/** Límites que valida la API: la cantidad sin signo y el largo del motivo. */
export const ADJUSTMENT_MAX_POINTS = 100;
export const ADJUSTMENT_REASON_MIN = 3;
export const ADJUSTMENT_REASON_MAX = 200;

/**
 * Una página de ajustes, del más reciente al más antiguo. Para la siguiente se pasa el
 * `nextCursor` recibido tal cual (es opaco); `null` significa que no hay más.
 */
export async function listPointAdjustments(
  client: ApiClient,
  familyId: string,
  filters: PointAdjustmentFilters,
  cursor?: string,
  limit?: number,
): Promise<PointAdjustmentPage> {
  const query = {
    ...(filters.memberId ? { memberId: filters.memberId } : {}),
    ...(cursor ? { cursor } : {}),
    ...(limit ? { limit } : {}),
  };
  const { data, response } = await client.GET('/api/v1/families/{familyId}/point-adjustments', {
    params: { path: { familyId }, query },
  });
  if (!data) throw new ApiResponseError(response.status);
  return data;
}

/** Da un bono (puntos positivos) o aplica un descuento (negativos). Cuenta desde ahora. */
export async function createPointAdjustment(
  client: ApiClient,
  familyId: string,
  input: CreatePointAdjustmentInput,
): Promise<PointAdjustmentResult> {
  const { data, error, response } = await client.POST(
    '/api/v1/families/{familyId}/point-adjustments',
    { params: { path: { familyId } }, body: input },
  );
  if (data) return { ok: true, adjustment: data };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/** El miembro se dio de baja en otra sesión: hay que recargar la familia para no ofrecerlo. */
export function isStaleAdjustmentError(failure: FormFailure): boolean {
  return failure.code === 'member_not_found';
}

/** Solo un admin activo da bonos o descuentos. */
export function canAdjustPoints(family: Family): boolean {
  const me = myMember(family);
  return me !== undefined && me.active && me.role === 'admin';
}

/** A quién se le puede ajustar: los miembros activos, menos el propio admin. */
export function adjustableMembers(family: Family): FamilyMember[] {
  return family.members.filter((member) => member.active && !member.isMe);
}

/**
 * Lee el formulario: «Bono / Descuento» más una cantidad sin signo, que se envía con él. Una
 * cantidad vacía o que no es un número se envía como 0, para que la API la rechace con su
 * mensaje (`NaN` no viaja en JSON).
 */
export function readAdjustmentForm(form: FormData): CreatePointAdjustmentInput {
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const amount = Number(text('amount') || '0');
  const sign = text('kind') === 'discount' ? -1 : 1;
  return {
    memberId: text('memberId'),
    points: Number.isFinite(amount) ? sign * amount : 0,
    reason: text('reason'),
  };
}

/** Los puntos con signo, p. ej. «+5 pts» o «−3 pts». */
export function formatAdjustmentPoints(points: number): string {
  return `${points > 0 ? '+' : '−'}${Math.abs(points)} pts`;
}

/** Lee los filtros de la URL. */
export function readAdjustmentFilters(search: Record<string, unknown>): PointAdjustmentFilters {
  const memberId =
    typeof search.memberId === 'string' && search.memberId ? search.memberId : undefined;
  return memberId ? { memberId } : {};
}
