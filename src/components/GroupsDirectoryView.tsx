import { ArrowRight, CheckCircle2, KeyRound, Users } from 'lucide-react';
import { GROUP_THEMES, STAGES, getGroupTheme } from '../constants/steamConfig';
import type { AlumnoRecord, EtapaRecord, EvaluacionRecord, GrupoRecord } from '../types';

interface GroupsDirectoryViewProps {
  grupos: GrupoRecord[];
  alumnos: AlumnoRecord[];
  etapas: EtapaRecord[];
  evaluaciones: EvaluacionRecord[];
  activeGroupId?: string | number;
  activeGroupNumero?: number;
  onSelectGroup: (selection: {
    grupoId?: string | number;
    grupoNumero: number;
    codigoGrupo?: string;
  }) => void;
}

export function GroupsDirectoryView({
  grupos,
  alumnos,
  etapas,
  evaluaciones,
  activeGroupId,
  activeGroupNumero,
  onSelectGroup,
}: GroupsDirectoryViewProps) {
  // Include all coded groups created in Supabase, plus base 1..9 groups if no coded groups replaced them
  const codedGroups = grupos.filter((g) => Boolean(g.codigo_grupo));
  const legacyOrBaseCards = GROUP_THEMES.map((theme) => {
    const existing = grupos.find((g) => !g.codigo_grupo && g.numero === theme.numero);
    return {
      id: existing?.id,
      numero: theme.numero,
      nombre: existing?.nombre || theme.nombreDefault,
      proyecto_titulo: existing?.proyecto_titulo || '',
      codigo_grupo: '',
      grado: existing?.grado || '',
      theme,
    };
  });

  const codedCards = codedGroups.map((g) => ({
    id: g.id,
    numero: g.numero,
    nombre: g.nombre,
    proyecto_titulo: g.proyecto_titulo || '',
    codigo_grupo: g.codigo_grupo || '',
    grado: g.grado || '',
    theme: getGroupTheme(g.numero),
  }));

  const cards = [...codedCards, ...legacyOrBaseCards];

  return (
    <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Pantallas de los Grupos
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Grupos activos con código único y grupos base de la clase conectados a Supabase.
          </p>
        </div>
        <div className="text-xs font-medium text-slate-500 tabular-nums">
          {codedCards.length} con código único · {alumnos.length} estudiantes ·{' '}
          {etapas.filter((e) => e.completada).length} etapas listas
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => {
          const { theme } = card;
          const members = alumnos.filter((a) => {
            if ((a.rol || 'alumno').toLowerCase() === 'docente') return false;
            if (card.codigo_grupo) {
              return (a.codigo || '').toUpperCase() === card.codigo_grupo.toUpperCase();
            }
            if (card.id !== undefined) {
              return String(a.grupo_id) === String(card.id) && !a.codigo;
            }
            return (
              a.grupo_numero === card.numero && !/-[EG][1-9]-/i.test(a.codigo || '')
            );
          });
          const groupStages = etapas.filter((e) =>
            card.codigo_grupo
              ? e.codigo_grupo?.toUpperCase() === card.codigo_grupo.toUpperCase()
              : card.id !== undefined
              ? (String(e.grupo_id) === String(card.id) && !e.codigo_grupo) ||
                (!e.codigo_grupo && e.grupo_numero === card.numero)
              : !e.codigo_grupo && e.grupo_numero === card.numero
          );

          const completedStageNums = new Set(
            groupStages.filter((e) => e.completada).map((e) => e.etapa_numero)
          );
          const completedCount = completedStageNums.size;
          const progressPct = Math.round((completedCount / STAGES.length) * 100);

          const evaluacion = evaluaciones.find((ev) =>
            card.codigo_grupo
              ? ev.codigo_grupo === card.codigo_grupo || String(ev.grupo_id) === String(card.id)
              : card.id !== undefined
              ? String(ev.grupo_id) === String(card.id) ||
                (!ev.codigo_grupo && ev.grupo_numero === card.numero)
              : ev.grupo_numero === card.numero
          );

          const isMine =
            activeGroupId !== undefined && card.id !== undefined
              ? String(activeGroupId) === String(card.id)
              : !card.codigo_grupo && activeGroupNumero === card.numero;

          return (
            <button
              key={card.codigo_grupo || `base-${card.numero}-${card.id ?? 'x'}`}
              type="button"
              onClick={() =>
                onSelectGroup({
                  grupoId: card.id,
                  grupoNumero: card.numero,
                  codigoGrupo: card.codigo_grupo || undefined,
                })
              }
              style={{
                borderColor: isMine ? theme.hex : undefined,
              }}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm hover:border-slate-300 transition-all active:scale-[0.99]"
            >
              <div className="w-full">
                {/* Top color identity strip */}
                <div
                  style={{ backgroundColor: theme.hex }}
                  className="mb-4 flex items-center justify-between rounded-xl px-3.5 py-2.5 text-white"
                >
                  <span className="font-display text-base font-extrabold tracking-tight truncate">
                    {card.nombre}
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums opacity-95 shrink-0 ml-2">
                    {completedCount}/7
                  </span>
                </div>

                <h3 className="font-display text-base font-bold text-slate-900 line-clamp-1">
                  {card.proyecto_titulo || 'Proyecto por definir'}
                </h3>

                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  {card.codigo_grupo ? (
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-700">
                      <KeyRound className="h-3 w-3" />
                      {card.codigo_grupo}
                    </span>
                  ) : (
                    <span>{theme.colorName}</span>
                  )}
                  {isMine && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold" style={{ color: theme.textAccent }}>
                        Tu grupo
                      </span>
                    </>
                  )}
                </div>

                {/* Progress bar */}
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs text-slate-600">
                    <span>Avance de ruta</span>
                    <span className="font-mono font-semibold tabular-nums">{progressPct}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      style={{ width: `${progressPct}%`, backgroundColor: theme.hex }}
                      className="h-full rounded-full transition-all duration-300"
                    />
                  </div>
                </div>

                {/* Mini 7-stage indicator */}
                <div className="mt-3 grid grid-cols-7 gap-1">
                  {STAGES.map((st) => {
                    const stRecs = groupStages.filter((e) => e.etapa_numero === st.numero);
                    const done = stRecs.some((e) => e.completada);
                    const hasDraft = stRecs.some((e) => Boolean(e.contenido || e.foto_url));
                    return (
                      <div
                        key={st.numero}
                        title={st.nombreCompleto}
                        style={{
                          backgroundColor: done
                            ? theme.hex
                            : hasDraft
                            ? theme.badgeBg
                            : '#F1F5F9',
                        }}
                        className="h-1.5 rounded-full"
                      />
                    );
                  })}
                </div>
              </div>

              <div className="mt-5 flex w-full items-center justify-between border-t border-slate-100 pt-3.5 text-xs">
                <div className="flex items-center gap-1.5 text-slate-600">
                  <Users className="h-3.5 w-3.5" />
                  <span className="tabular-nums">
                    {members.length === 0
                      ? 'Sin integrantes'
                      : `${members.length} ${members.length === 1 ? 'estudiante' : 'estudiantes'}`}
                  </span>
                </div>

                <div className="flex items-center gap-1 font-semibold" style={{ color: theme.textAccent }}>
                  {evaluacion?.promedio ? (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {evaluacion.promedio.toFixed(1)}/5
                    </span>
                  ) : (
                    <span>Abrir</span>
                  )}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
