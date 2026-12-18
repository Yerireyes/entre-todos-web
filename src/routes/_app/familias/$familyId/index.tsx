import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { AddMemberForm, MemberCard } from '../../../../components/family-members';
import { PendingChangeNotice } from '../../../../components/family-settings';
import { MyPendingPenalties } from '../../../../components/penalty-list';
import { PeriodSection } from '../../../../components/period-progress';
import { familyQuery } from '../../../../lib/api/queries';
import { PERIOD_LABELS, WEEKDAY_LABELS, isFamilyAdmin } from '../../../../lib/families/families';

const heroLink =
  'inline-block rounded-full bg-white/15 px-4 py-2 text-sm font-bold text-white transition hover:bg-white/25';

/** Que la familia exista lo comprueba `route.tsx`, común a todas sus páginas. */
export const Route = createFileRoute('/_app/familias/$familyId/')({
  component: FamilyPage,
});

function FamilyPage() {
  const { familyId } = Route.useParams();
  const { data: family } = useSuspenseQuery(familyQuery(familyId));
  // El loader ya descartó el caso null; si la caché se vacía al salir, no se pinta nada.
  if (!family) return null;

  const canManage = isFamilyAdmin(family);
  const active = family.members.filter((member) => member.active);
  const inactive = family.members.filter((member) => !member.active);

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
        <div className="mt-4">
          <PendingChangeNotice family={family} canCancel={false} tone="dark" />
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link
            to="/familias/$familyId/catalogo"
            params={{ familyId: family.id }}
            className={heroLink}
          >
            Catálogo de tareas →
          </Link>
          <Link
            to="/familias/$familyId/penitencias"
            params={{ familyId: family.id }}
            className={heroLink}
          >
            Penitencias →
          </Link>
          <Link
            to="/familias/$familyId/historial"
            params={{ familyId: family.id }}
            className={heroLink}
          >
            Historial →
          </Link>
          {canManage ? (
            <Link
              to="/familias/$familyId/ajustes"
              params={{ familyId: family.id }}
              className={heroLink}
            >
              Ajustes →
            </Link>
          ) : null}
        </div>
      </section>

      <PeriodSection family={family} />

      <MyPendingPenalties family={family} />

      <section>
        <h2 className="text-lg font-bold">Miembros</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {active.map((member) => (
            <MemberCard
              key={member.id}
              familyId={family.id}
              familyName={family.name}
              member={member}
              canManage={canManage}
            />
          ))}
        </ul>
        <div className="mt-4">
          {canManage ? (
            <AddMemberForm familyId={family.id} />
          ) : (
            <p className="rounded-2xl border-2 border-dashed border-ink/15 p-5 text-center text-sm text-ink/70">
              Solo quien administra la familia puede añadir o editar miembros.
            </p>
          )}
        </div>
      </section>

      {inactive.length > 0 ? (
        <section>
          <h2 className="text-lg font-bold">De baja</h2>
          <p className="mt-1 text-sm text-ink/70">Conservan su historial y se pueden reactivar.</p>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {inactive.map((member) => (
              <MemberCard
                key={member.id}
                familyId={family.id}
                familyName={family.name}
                member={member}
                canManage={canManage}
              />
            ))}
          </ul>
        </section>
      ) : null}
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
