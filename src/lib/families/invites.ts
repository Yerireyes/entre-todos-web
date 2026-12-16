import type { Client } from 'openapi-fetch';
import { toFormFailure, type FormFailure } from '../api/errors';
import type { components, paths } from '../api/schema';
import type { Family, FamilyMember } from './families';

type Schemas = components['schemas'];
type ApiClient = Client<paths>;

export type MemberInvite = Schemas['MemberInvite'];
export type InvitePreview = Schemas['InvitePreview'];

export type CreateInviteResult =
  { ok: true; invite: MemberInvite } | { ok: false; error: FormFailure };
export type InvitePreviewResult =
  { ok: true; preview: InvitePreview } | { ok: false; error: FormFailure };
export type AcceptInviteResult = { ok: true; family: Family } | { ok: false; error: FormFailure };

/** Ruta de la web que abre una invitación; el token va en el fragmento (`#`). */
export const INVITE_PATH = '/invitacion';

/** Solo se invita a reclamar un perfil activo que aún no tiene cuenta. */
export function canInvite(member: Pick<FamilyMember, 'active' | 'hasAccount'>): boolean {
  return member.active && !member.hasAccount;
}

/**
 * Genera una invitación para el miembro. El token solo se entrega esta vez (la API guarda su
 * hash) y anula las invitaciones anteriores de ese miembro.
 */
export async function createInvite(
  client: ApiClient,
  familyId: string,
  memberId: string,
): Promise<CreateInviteResult> {
  const { data, error, response } = await client.POST(
    '/api/v1/families/{familyId}/members/{memberId}/invites',
    { params: { path: { familyId, memberId } } },
  );
  if (data) return { ok: true, invite: data };
  return { ok: false, error: toFormFailure(error, response.status) };
}

/** Familia y perfil a los que invita el token. No necesita sesión. */
export async function previewInvite(
  client: ApiClient,
  token: string,
): Promise<InvitePreviewResult> {
  const { data, error, response } = await client.POST('/api/v1/invites/preview', {
    body: { token },
  });
  if (data) return { ok: true, preview: data };
  return { ok: false, error: toInviteFailure(error, response.status) };
}

/** Enlaza la cuenta de la sesión al miembro invitado y devuelve su familia. */
export async function acceptInvite(client: ApiClient, token: string): Promise<AcceptInviteResult> {
  const { data, error, response } = await client.POST('/api/v1/invites/accept', {
    body: { token },
  });
  if (data) return { ok: true, family: data };
  return { ok: false, error: toInviteFailure(error, response.status) };
}

/**
 * Un token con formato inválido (400) es un enlace mal copiado: el error por campo de la API
 * no le dice nada a quien abrió el enlace.
 */
function toInviteFailure(error: unknown, status: number): FormFailure {
  const failure = toFormFailure(error, status);
  if (status !== 400) return failure;
  return {
    message: 'Este enlace de invitación no es válido. Revisa que lo copiaste entero.',
    fieldErrors: {},
  };
}

/**
 * Enlace para compartir. El token va en el fragmento: el navegador no lo envía al servidor de
 * la web, así que no queda en sus logs.
 */
export function inviteLink(origin: string, token: string): string {
  return `${origin}${INVITE_PATH}#${encodeURIComponent(token)}`;
}

/** Token del fragmento de la URL (`#abc…`), o `null` si no hay. */
export function readInviteToken(hash: string): string | null {
  let token = hash.startsWith('#') ? hash.slice(1) : hash;
  try {
    token = decodeURIComponent(token);
  } catch {
    // Un `%` suelto: se usa tal cual y la API dirá si es válido.
  }
  token = token.trim();
  return token === '' ? null : token;
}

type TokenStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const PENDING_KEY = 'entre-todos:invitacion';

/**
 * Token de la invitación que se está aceptando. El del fragmento manda y se guarda en
 * `sessionStorage`, para no perderlo al pasar por el login o el registro (que vuelven a
 * `/invitacion` sin el fragmento). Si el almacenamiento falla, solo vale el del fragmento.
 */
export function resolveInviteToken(hash: string, storage: TokenStorage | null): string | null {
  const fromHash = readInviteToken(hash);
  try {
    if (fromHash) {
      storage?.setItem(PENDING_KEY, fromHash);
      return fromHash;
    }
    return storage?.getItem(PENDING_KEY) ?? null;
  } catch {
    return fromHash;
  }
}

/** Olvida el token pendiente, p. ej. al aceptar la invitación. */
export function clearInviteToken(storage: TokenStorage | null): void {
  try {
    storage?.removeItem(PENDING_KEY);
  } catch {
    // Sin almacenamiento no hay nada que borrar.
  }
}

/** Fecha de caducidad legible, p. ej. «22 de diciembre de 2026 a las 14:40». */
export function formatInviteExpiry(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('es', {
    dateStyle: 'long',
    timeStyle: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(iso));
}
