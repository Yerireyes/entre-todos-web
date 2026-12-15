import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute, notFound } from '@tanstack/react-router';
import { familyQuery } from '../../../lib/api/queries';
import {
  PERIOD_LABELS,
  ROLE_LABELS,
  WEEKDAY_LABELS,
  type FamilyMember,
} from '../../../lib/families/families';

export const Route = createFileRoute('/_app/familias/$familyId')({
  loader: async ({ context, params }) => {
    const family = await context.queryClient.ensureQueryData(familyQuery(params.familyId));
    if (!family) throw notFound();
  },
  notFoundComponent: () => (
    <div className="py-20 text-center">
      <p className="text-lg">Esta familia no existe o no eres miembro. 🧹</p>
      <Link to="/inicio" className="mt-4 inline-block font-bold text-brand-700 hover:underline">
        Volver a tus familias
      </Link>
    </div>
  ),
  component: FamilyPage,
});

function FamilyPage() {
  const { familyId } = Route.useParams();
  const { data: family } = useSuspenseQuery(familyQuery(familyId));
  // El loader ya descartó el caso null; si la caché se vacía al salir, no se pinta nada.
  if (!family) return null;

  const period = `${PERIOD_LABELS[family.periodType]}${
    family.periodType !== 'monthly'
      ? `, empieza el ${WEEKDAY_LABELS[family.weekStartsOn]?.toLowerCase()}`
      : ''
  }`;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-brand-700 px-6 py-10 text-white sm:px-10">
        <Link to="/inicio" className="text-sm font-bold text-brand-100 hover:underline">
          ← Tus familias
        </Link>
        <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">{family.name}</h1>
        <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm text-brand-100 sm:grid-cols-3">
          <Fact label="Periodo" value={period} />
          <Fact label="Zona horaria" value={family.timezone} />
          <Fact
            label="Meta común"
            value={
              family.targetPoints === null ? 'Cada uno la suya' : `${family.targetPoints} puntos`
            }
          />
        </dl>
      </section>

      <section>
        <h2 className="text-lg font-bold">Miembros</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {family.members.map((member) => (
            <MemberCard key={member.id} member={member} />
          ))}
        </ul>
        <p className="mt-4 rounded-2xl border-2 border-dashed border-ink/15 p-5 text-center text-sm text-ink/70">
          Pronto podrás sumar miembros e invitarlos a la app.
        </p>
      </section>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-bold uppercase tracking-widest text-xs text-brand-100/80">{label}</dt>
      <dd className="mt-0.5 font-semibold text-white">{value}</dd>
    </div>
  );
}

function MemberCard({ member }: { member: FamilyMember }) {
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
      <span
        aria-hidden
        className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-100 text-lg font-extrabold text-brand-900"
        style={member.color ? { backgroundColor: member.color } : undefined}
      >
        {member.displayName.charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0">
        <p className="truncate font-bold">
          {member.displayName}
          {member.isMe ? <span className="font-semibold text-ink/60"> (tú)</span> : null}
        </p>
        <p className="text-sm text-ink/70">
          {ROLE_LABELS[member.role]} · capacidad {member.capacityPercent}%
          {member.hasAccount ? '' : ' · sin cuenta'}
        </p>
      </div>
    </li>
  );
}
