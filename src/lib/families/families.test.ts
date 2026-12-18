import { describe, expect, it } from 'vitest';
import { createFakeApi, json } from '../auth/fake-api.test-helper';
import {
  addMember,
  assignableRoles,
  createFamily,
  isFamilyAdmin,
  memberChanges,
  readNewMemberForm,
  updateMember,
  getFamily,
  listMyFamilies,
  readCreateFamilyForm,
  timeZoneOptions,
  type CreateFamilyInput,
  type Family,
} from './families';

const FAMILY_ID = '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4e';

const family: Family = {
  id: FAMILY_ID,
  name: 'Casa Reyes',
  timezone: 'America/Lima',
  weekStartsOn: 1,
  periodType: 'weekly',
  targetPoints: null,
  settings: { childLogsRequireApproval: true, adultsCanManageCatalog: false },
  pendingChange: null,
  createdAt: '2026-12-15T19:40:00.000Z',
  members: [
    {
      id: '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c4f',
      displayName: 'Ana',
      role: 'admin',
      capacityPercent: 100,
      targetPoints: null,
      color: null,
      avatarUrl: null,
      hasAccount: true,
      isMe: true,
      active: true,
    },
  ],
};

const input: CreateFamilyInput = {
  name: 'Casa Reyes',
  timezone: 'America/Lima',
  weekStartsOn: 1,
  periodType: 'weekly',
  targetPoints: null,
};

describe('familias', () => {
  it('lista las familias del usuario', async () => {
    const api = createFakeApi();
    const mine = [
      { id: FAMILY_ID, name: 'Casa Reyes', myMemberId: family.members[0]!.id, myRole: 'admin' },
    ];
    api.on('GET', '/api/v1/families/mine', () => json(200, mine));

    expect(await listMyFamilies(api.client)).toEqual(mine);
  });

  it('si la lista falla lanza el error, para que la consulta lo muestre', async () => {
    const api = createFakeApi();
    api.on('GET', '/api/v1/families/mine', () => json(500, { statusCode: 500, message: 'Error' }));

    await expect(listMyFamilies(api.client)).rejects.toThrow('500');
  });

  it('trae una familia por id', async () => {
    const api = createFakeApi();
    api.on('GET', `/api/v1/families/${FAMILY_ID}`, () => json(200, family));

    expect(await getFamily(api.client, FAMILY_ID)).toEqual(family);
  });

  it('una familia ajena o inexistente (404) o un id inválido (400) es null', async () => {
    const api = createFakeApi();
    api.on('GET', `/api/v1/families/${FAMILY_ID}`, () =>
      json(404, { statusCode: 404, message: 'No existe' }),
    );
    api.on('GET', '/api/v1/families/no-es-uuid', () =>
      json(400, { statusCode: 400, message: 'Datos inválidos' }),
    );

    expect(await getFamily(api.client, FAMILY_ID)).toBeNull();
    expect(await getFamily(api.client, 'no-es-uuid')).toBeNull();
  });

  it('crea la familia enviando el formulario tal cual', async () => {
    const api = createFakeApi();
    api.on('POST', '/api/v1/families', () => json(201, family));

    expect(await createFamily(api.client, input)).toEqual({ ok: true, family });
    expect(await api.calls[0]!.json()).toEqual(input);
  });

  it('los errores de validación de la API quedan junto a cada campo', async () => {
    const api = createFakeApi();
    api.on('POST', '/api/v1/families', () =>
      json(400, {
        statusCode: 400,
        message: 'Revisa los datos del formulario',
        issues: [{ path: 'timezone', message: 'Zona horaria desconocida' }],
      }),
    );

    expect(await createFamily(api.client, { ...input, timezone: 'Marte/Olympus' })).toEqual({
      ok: false,
      error: {
        message: 'Revisa los datos del formulario',
        fieldErrors: { timezone: 'Zona horaria desconocida' },
      },
    });
  });
});

describe('formulario de alta', () => {
  it('convierte los campos al cuerpo de la API', () => {
    const form = new FormData();
    form.set('name', '  Casa Reyes ');
    form.set('timezone', 'America/Lima');
    form.set('weekStartsOn', '0');
    form.set('periodType', 'monthly');
    form.set('targetPoints', '120');

    expect(readCreateFamilyForm(form)).toEqual({
      name: 'Casa Reyes',
      timezone: 'America/Lima',
      weekStartsOn: 0,
      periodType: 'monthly',
      targetPoints: 120,
    });
  });

  it('una meta vacía es null: la familia no tiene meta común', () => {
    const form = new FormData();
    form.set('targetPoints', ' ');

    expect(readCreateFamilyForm(form).targetPoints).toBeNull();
  });

  it('la zona elegida siempre está entre las opciones', () => {
    expect(timeZoneOptions('America/Lima')).toContain('America/Lima');
    expect(timeZoneOptions('UTC')[0]).toBe('UTC');
  });
});

const MEMBER_ID = family.members[0]!.id;
const MEMBERS = `/api/v1/families/${FAMILY_ID}/members`;

const child = {
  ...family.members[0]!,
  id: '0193b0a6-7c1e-7f3a-9d2b-5e8f1a2b3c50',
  displayName: 'Mateo',
  role: 'child' as const,
  capacityPercent: 40,
  color: '#e76f51',
  hasAccount: false,
  isMe: false,
};

function formOf(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
}

describe('miembros', () => {
  it('solo un admin de la familia gestiona miembros', () => {
    expect(isFamilyAdmin(family)).toBe(true);
    const asAdult = { ...family, members: [{ ...family.members[0]!, role: 'adult' as const }] };
    expect(isFamilyAdmin(asAdult)).toBe(false);
  });

  it('da de alta un miembro sin cuenta', async () => {
    const api = createFakeApi();
    api.on('POST', MEMBERS, () => json(201, child));

    const newMember = { displayName: 'Mateo', role: 'child' as const, targetPoints: null };
    expect(await addMember(api.client, FAMILY_ID, newMember)).toEqual({ ok: true, member: child });
    expect(await api.calls[0]!.json()).toEqual(newMember);
  });

  it('un cambio que deja la familia sin admin trae el código de la API', async () => {
    const api = createFakeApi();
    api.on('PATCH', `${MEMBERS}/${MEMBER_ID}`, () =>
      json(409, {
        statusCode: 409,
        code: 'last_admin',
        message: 'Nombra a otro admin antes de este cambio',
      }),
    );

    expect(await updateMember(api.client, FAMILY_ID, MEMBER_ID, { role: 'adult' })).toEqual({
      ok: false,
      error: {
        message: 'Nombra a otro admin antes de este cambio',
        fieldErrors: {},
        code: 'last_admin',
      },
    });
  });

  it('dar de baja envía solo active: false', async () => {
    const api = createFakeApi();
    api.on('PATCH', `${MEMBERS}/${child.id}`, () => json(200, { ...child, active: false }));

    const result = await updateMember(api.client, FAMILY_ID, child.id, { active: false });
    expect(result.ok && result.member.active).toBe(false);
    expect(await api.calls[0]!.json()).toEqual({ active: false });
  });

  it('el alta sin capacidad deja que la API ponga la de su rol', () => {
    expect(
      readNewMemberForm(formOf({ displayName: ' Mateo ', role: 'child', capacityPercent: '' })),
    ).toEqual({
      displayName: 'Mateo',
      role: 'child',
      targetPoints: null,
    });
    expect(
      readNewMemberForm(formOf({ displayName: 'Lucía', role: 'adult', capacityPercent: '80' })),
    ).toEqual({
      displayName: 'Lucía',
      role: 'adult',
      capacityPercent: 80,
      targetPoints: null,
    });
  });

  it('la edición envía solo lo que cambió', () => {
    const unchanged = formOf({
      displayName: 'Mateo',
      role: 'child',
      capacityPercent: '40',
      targetPoints: '',
      color: '#E76F51',
    });
    expect(memberChanges(child, unchanged)).toEqual({});

    const edited = formOf({
      displayName: 'Mateo R.',
      role: 'child',
      capacityPercent: '50',
      targetPoints: '30',
      color: '#2a9d8f',
    });
    expect(memberChanges(child, edited)).toEqual({
      displayName: 'Mateo R.',
      capacityPercent: 50,
      targetPoints: 30,
      color: '#2a9d8f',
    });
  });

  it('sin campo de color no se toca el color del miembro', () => {
    const form = formOf({
      displayName: 'Ana',
      role: 'admin',
      capacityPercent: '100',
      targetPoints: '',
    });
    expect(memberChanges(family.members[0]!, form)).toEqual({});
  });

  it('el color vacío lo quita (null), y si ya no tenía no cambia nada', () => {
    const base = { displayName: 'Mateo', role: 'child', capacityPercent: '40', targetPoints: '' };
    expect(memberChanges(child, formOf({ ...base, color: '' }))).toEqual({ color: null });
    expect(memberChanges({ ...child, color: null }, formOf({ ...base, color: '' }))).toEqual({});
  });

  it('solo un miembro con cuenta puede ser admin', () => {
    expect(assignableRoles({ hasAccount: true })).toEqual(['admin', 'adult', 'child']);
    expect(assignableRoles({ hasAccount: false })).toEqual(['adult', 'child']);
  });
});
