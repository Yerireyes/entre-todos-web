import type { Client } from 'openapi-fetch';
import type { components, paths } from '../api/schema';
import { ApiResponseError } from '../api/errors';
import type { FamilyMember } from '../families/families';

type Schemas = components['schemas'];
type ApiClient = Client<paths>;

export type ClosedPeriod = Schemas['ClosedPeriod'];
export type ClosedPeriodPage = Schemas['ClosedPeriodPage'];
export type MemberPeriodResult = Schemas['MemberPeriodResult'];

/**
 * Una página de periodos cerrados, del más reciente al más antiguo. Para la siguiente se pasa el
 * `nextCursor` recibido tal cual (es opaco); `null` significa que no hay más.
 */
export async function listClosedPeriods(
  client: ApiClient,
  familyId: string,
  cursor?: string,
  limit?: number,
): Promise<ClosedPeriodPage> {
  const query = {
    ...(cursor ? { cursor } : {}),
    ...(limit ? { limit } : {}),
  };
  const { data, response } = await client.GET('/api/v1/families/{familyId}/periods', {
    params: { path: { familyId }, query },
  });
  if (!data) throw new ApiResponseError(response.status);
  return data;
}

/** Resumen de un periodo cerrado: «Todos llegaron a la meta», «2 de 3 llegaron a la meta»… */
export function periodSummary(period: Pick<ClosedPeriod, 'members'>): string {
  const total = period.members.length;
  const met = period.members.filter((result) => result.met).length;
  if (total === 0) return 'Nadie se evaluó';
  if (met === total) return total === 1 ? 'Llegó a la meta' : 'Todos llegaron a la meta';
  if (met === 0) return 'Nadie llegó a la meta';
  return `${met} de ${total} llegaron a la meta`;
}

export interface PeriodResultRow {
  result: MemberPeriodResult;
  /** Nombre para mostrar, con «(tú)» si es el usuario; «Alguien» si ya no está en la familia. */
  name: string;
  /** Si el miembro está dado de baja (o ya no aparece): se muestra atenuado. */
  inactive: boolean;
  color: string | null;
}

/**
 * Resultados de un periodo cruzados con los miembros de la familia, que incluyen a los dados de
 * baja. Se respeta el orden de la API (admins, adultos y niños).
 */
export function periodResultRows(
  period: Pick<ClosedPeriod, 'members'>,
  members: readonly FamilyMember[],
): PeriodResultRow[] {
  return period.members.map((result) => {
    const member = members.find((item) => item.id === result.memberId);
    return {
      result,
      name: member ? `${member.displayName}${member.isMe ? ' (tú)' : ''}` : 'Alguien',
      inactive: !member?.active,
      color: member?.color ?? null,
    };
  });
}
