import { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  KeyRound,
  MessageSquare,
  RefreshCw,
  Save,
  Send,
  Users,
  X,
} from 'lucide-react';
import {
  GROUP_THEMES,
  MAX_STUDENTS_PER_GROUP,
  RUBRIC_CRITERIA,
  STAGES,
  getGroupTheme,
} from '../constants/steamConfig';
import { exportReportExcel, exportReportPDF } from '../lib/exporters';
import {
  matchesGroupScope,
  resetVotosGrupoEtapa2,
  resolveEtapa2GroupState,
  saveEtapaToSupabase,
  saveEvaluacionToSupabase,
  setPropuestaGanadoraToSupabase,
} from '../lib/supabaseService';
import type {
  AlumnoRecord,
  EtapaComentario,
  EtapaRecord,
  EvaluacionRecord,
  GrupoRecord,
  PropuestaRecord,
  RolEtapa3Record,
  SessionUser,
  VotoEtapa2Record,
} from '../types';
import { formatCOP } from './Etapa2Workspace';

interface TeacherPanelViewProps {
  session: SessionUser;
  grupos: GrupoRecord[];
  alumnos: AlumnoRecord[];
  etapas: EtapaRecord[];
  evaluaciones: EvaluacionRecord[];
  propuestas: PropuestaRecord[];
  votosEtapa2: VotoEtapa2Record[];
  rolesEtapa3?: RolEtapa3Record[];
  onRefresh: () => Promise<void>;
  onOpenGroupWorkspace: (selection: {
    grupoId?: string | number;
    grupoNumero: number;
    codigoGrupo?: string;
  }) => void;
}

interface DisplayGroupItem {
  key: string;
  id?: string | number;
  numero: number;
  nombre: string;
  proyecto_titulo: string;
  codigo_grupo: string;
}

export function TeacherPanelView({
  session,
  grupos,
  alumnos,
  etapas,
  evaluaciones,
  propuestas,
  votosEtapa2,
  rolesEtapa3 = [],
  onRefresh,
  onOpenGroupWorkspace,
}: TeacherPanelViewProps) {
  const [tab, setTab] = useState<'grupos' | 'propuestas' | 'etapas' | 'rubrica'>('grupos');
  const [refreshing, setRefreshing] = useState(false);
  const [busyWinnerKey, setBusyWinnerKey] = useState<string | null>(null);
  const [propActionMsg, setPropActionMsg] = useState('');
  const [propActionErr, setPropActionErr] = useState('');

  // Build unified list: coded groups first + base/legacy groups 1..9
  const codedGroups: DisplayGroupItem[] = grupos
    .filter((g) => Boolean(g.codigo_grupo))
    .map((g) => ({
      key: `coded-${g.codigo_grupo}`,
      id: g.id,
      numero: g.numero,
      nombre: g.nombre,
      proyecto_titulo: g.proyecto_titulo || '',
      codigo_grupo: g.codigo_grupo || '',
    }));

  const legacyOrBaseGroups: DisplayGroupItem[] = GROUP_THEMES.map((t) => {
    const existing = grupos.find((g) => !g.codigo_grupo && g.numero === t.numero);
    return {
      key: `base-${t.numero}`,
      id: existing?.id,
      numero: t.numero,
      nombre: existing?.nombre || t.nombreDefault,
      proyecto_titulo: existing?.proyecto_titulo || '',
      codigo_grupo: '',
    };
  });

  const displayGroups: DisplayGroupItem[] = [...codedGroups, ...legacyOrBaseGroups];

  const getGroupMembers = (g: DisplayGroupItem) =>
    alumnos.filter((a) => {
      if ((a.rol || 'alumno').toLowerCase() === 'docente') return false;
      if (g.codigo_grupo && a.codigo) {
        return a.codigo.toUpperCase() === g.codigo_grupo.toUpperCase();
      }
      if (g.id !== undefined && a.grupo_id !== null && a.grupo_id !== undefined) {
        return String(a.grupo_id) === String(g.id) && !a.codigo;
      }
      return !g.codigo_grupo && !a.codigo && a.grupo_numero === g.numero;
    });

  const getGroupStages = (g: DisplayGroupItem) =>
    etapas.filter((e) => {
      if (g.codigo_grupo && e.codigo_grupo) {
        return e.codigo_grupo === g.codigo_grupo;
      }
      if (g.id !== undefined && e.grupo_id !== null && e.grupo_id !== undefined) {
        return String(e.grupo_id) === String(g.id);
      }
      return !e.codigo_grupo && e.grupo_numero === g.numero;
    });

  const getGroupEval = (g: DisplayGroupItem) =>
    evaluaciones.find((ev) => {
      if (g.codigo_grupo && ev.codigo_grupo) {
        return ev.codigo_grupo === g.codigo_grupo;
      }
      if (g.id !== undefined && ev.grupo_id !== null && ev.grupo_id !== undefined) {
        return String(ev.grupo_id) === String(g.id);
      }
      return !g.codigo_grupo && ev.grupo_numero === g.numero;
    });

  // Selected cell for Stage Matrix inspection
  const [inspectCell, setInspectCell] = useState<{
    groupKey: string;
    etapaNumero: number;
  } | null>(null);

  const [teacherComment, setTeacherComment] = useState('');
  const [savingTeacherComment, setSavingTeacherComment] = useState(false);

  // Rubric state
  const [evalGroupKey, setEvalGroupKey] = useState<string>(
    displayGroups[0]?.key || 'base-1'
  );
  const selectedEvalGroup =
    displayGroups.find((g) => g.key === evalGroupKey) ?? displayGroups[0];

  const [scores, setScores] = useState({
    criterio_problema: 3,
    criterio_mapa: 3,
    criterio_solucion: 3,
    criterio_prototipo: 3,
    criterio_expo: 3,
  });
  const [notas, setNotas] = useState('');
  const [savingEval, setSavingEval] = useState(false);
  const [evalSavedMsg, setEvalSavedMsg] = useState('');
  const [evalError, setEvalError] = useState('');

  useEffect(() => {
    if (!selectedEvalGroup) return;
    const existing = getGroupEval(selectedEvalGroup);
    if (existing) {
      setScores({
        criterio_problema: existing.criterio_problema,
        criterio_mapa: existing.criterio_mapa,
        criterio_solucion: existing.criterio_solucion,
        criterio_prototipo: existing.criterio_prototipo,
        criterio_expo: existing.criterio_expo,
      });
      setNotas(existing.notas || '');
    } else {
      setScores({
        criterio_problema: 3,
        criterio_mapa: 3,
        criterio_solucion: 3,
        criterio_prototipo: 3,
        criterio_expo: 3,
      });
      setNotas('');
    }
    setEvalSavedMsg('');
    setEvalError('');
  }, [evalGroupKey, evaluaciones.length]);

  const liveAverage = (
    (scores.criterio_problema +
      scores.criterio_mapa +
      scores.criterio_solucion +
      scores.criterio_prototipo +
      scores.criterio_expo) /
    5
  ).toFixed(2);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveEvaluacion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvalGroup) return;
    setSavingEval(true);
    setEvalSavedMsg('');
    setEvalError('');
    try {
      await saveEvaluacionToSupabase({
        grupoId: selectedEvalGroup.id,
        grupoNumero: selectedEvalGroup.numero,
        codigoGrupo: selectedEvalGroup.codigo_grupo,
        ...scores,
        notas,
        evaluador: session.nombre,
      });
      await onRefresh();
      setEvalSavedMsg(
        `Evaluación de ${selectedEvalGroup.nombre} guardada en Supabase.`
      );
    } catch (err: unknown) {
      setEvalError(
        err instanceof Error ? err.message : 'No se pudo guardar la evaluación en Supabase.'
      );
    } finally {
      setSavingEval(false);
    }
  };

  const inspectedGroup = inspectCell
    ? displayGroups.find((g) => g.key === inspectCell.groupKey)
    : undefined;

  const inspectedRecords =
    inspectCell && inspectedGroup
      ? getGroupStages(inspectedGroup).filter(
          (e) => e.etapa_numero === inspectCell.etapaNumero
        )
      : [];

  const handleAddTeacherComment = async (
    targetRecord: EtapaRecord | undefined,
    groupItem: DisplayGroupItem,
    etapaNumero: number
  ) => {
    const clean = teacherComment.trim();
    if (!clean || savingTeacherComment) return;

    setSavingTeacherComment(true);
    try {
      const newCmt: EtapaComentario = {
        id: `tcmt-${Date.now()}`,
        autor: session.nombre,
        rol: 'teacher',
        texto: clean,
        created_at: new Date().toISOString(),
      };
      const existingCmts = targetRecord?.comentarios ?? [];
      await saveEtapaToSupabase({
        grupoId: groupItem.id,
        grupoNumero: groupItem.numero,
        codigoGrupo: groupItem.codigo_grupo,
        alumnoNombre: targetRecord?.alumno_nombre || session.nombre,
        etapaNumero,
        titulo: STAGES.find((s) => s.numero === etapaNumero)?.titulo ?? '',
        contenido: targetRecord?.contenido ?? '',
        foto_url: targetRecord?.foto_url ?? '',
        actividades_completadas: targetRecord?.actividades_completadas ?? [],
        completada: Boolean(targetRecord?.completada),
        chat_historial: targetRecord?.chat_historial ?? [],
        comentarios: [...existingCmts, newCmt],
        ultimo_editor: session.nombre,
      });
      setTeacherComment('');
      await onRefresh();
    } finally {
      setSavingTeacherComment(false);
    }
  };

  const totalCompletedStages = etapas.filter((e) => e.completada).length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
      {/* Header + Export Buttons */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Panel del Profe
          </h1>
          <p className="mt-1 text-sm text-slate-600 tabular-nums">
            {displayGroups.length} grupos ({codedGroups.length} con código) · {alumnos.length} alumnos · {totalCompletedStages} etapas completadas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
          <button
            type="button"
            onClick={() => exportReportPDF({ grupos, alumnos, etapas, evaluaciones })}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <FileText className="h-4 w-4" />
            Descargar PDF
          </button>
          <button
            type="button"
            onClick={() => exportReportExcel({ grupos, alumnos, etapas, evaluaciones })}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Descargar Excel
          </button>
        </div>
      </div>

      {/* View Switch Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => setTab('grupos')}
          className={`min-h-[44px] flex-1 rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
            tab === 'grupos' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Progreso por Grupo
        </button>
        <button
          type="button"
          onClick={() => setTab('propuestas')}
          className={`min-h-[44px] flex-1 rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
            tab === 'propuestas' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Propuestas y Ganadoras ({propuestas.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('etapas')}
          className={`min-h-[44px] flex-1 rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
            tab === 'etapas' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Progreso por Etapa
        </button>
        <button
          type="button"
          onClick={() => setTab('rubrica')}
          className={`min-h-[44px] flex-1 rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
            tab === 'rubrica' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Rúbrica 1–5 y Notas
        </button>
      </div>

      {/* TAB 1: Progreso por Grupo */}
      {tab === 'grupos' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {displayGroups.map((g) => {
            const theme = getGroupTheme(g.numero);
            const members = getGroupMembers(g);
            const gStages = getGroupStages(g);
            const doneCount = new Set(
              gStages.filter((e) => e.completada).map((e) => e.etapa_numero)
            ).size;
            const stage1Count = gStages.filter((e) => e.etapa_numero === 1).length;
            const totalMsgs = gStages.reduce(
              (acc, item) => acc + (item.chat_historial?.length ?? 0),
              0
            );
            const ev = getGroupEval(g);

            return (
              <div
                key={g.key}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        style={{ backgroundColor: theme.hex }}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-display text-sm font-extrabold text-white tabular-nums"
                      >
                        E{g.numero}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-display text-base font-bold text-slate-900 truncate">
                          {g.proyecto_titulo || g.nombre}
                        </h3>
                        <p className="text-xs text-slate-500 truncate">
                          {g.codigo_grupo ? `${g.codigo_grupo} · ` : `${theme.colorName} · `}
                          {stage1Count} Etapa 1 · {totalMsgs} msgs mentor
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono text-base font-bold tabular-nums text-slate-900">
                        {doneCount}/7
                      </div>
                      <div className="text-[11px] text-slate-500">etapas</div>
                    </div>
                  </div>

                  <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      style={{
                        width: `${Math.round((doneCount / 7) * 100)}%`,
                        backgroundColor: theme.hex,
                      }}
                      className="h-full rounded-full transition-all"
                    />
                  </div>

                  <div className="mt-4 flex items-start gap-2 text-xs text-slate-600">
                    <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span>
                      {members.length > 0
                        ? members.map((m) => m.nombre).join(', ')
                        : 'Sin estudiantes registrados'}
                    </span>
                  </div>

                  {(() => {
                    const gProps = propuestas.filter((p) =>
                      matchesGroupScope(p, g.codigo_grupo, g.numero)
                    );
                    const gVotes = votosEtapa2.filter((v) =>
                      matchesGroupScope(v, g.codigo_grupo, g.numero)
                    );
                    const { winner, isTie, needsConsensus, studentVotes } =
                      resolveEtapa2GroupState(gProps, gVotes);
                    if (winner) {
                      return (
                        <div
                          style={{ backgroundColor: theme.softBg, borderColor: theme.softBorder }}
                          className="mt-3 rounded-xl border px-3.5 py-2.5 text-xs text-slate-800"
                        >
                          <div className="flex items-center gap-1.5 font-bold text-slate-900">
                            <Award className="h-3.5 w-3.5 shrink-0" style={{ color: theme.hex }} />
                            <span>Ganadora E2: {winner.titulo}</span>
                          </div>
                          <div className="mt-0.5 text-slate-600">
                            Autor: {winner.nombre_alumno} · {formatCOP(winner.costo)}
                          </div>
                        </div>
                      );
                    }
                    if (gProps.length > 0) {
                      return (
                        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600 tabular-nums">
                          Etapa 2: {gProps.length} propuestas · {studentVotes.length}/{MAX_STUDENTS_PER_GROUP} votos
                          {isTie
                            ? ' · Empate pendiente'
                            : needsConsensus
                            ? ' · Consenso pendiente'
                            : ''}
                        </div>
                      );
                    }
                    return null;
                  })()}

                  {(() => {
                    const gRoles3 = rolesEtapa3.filter((r) =>
                      matchesGroupScope(r, g.codigo_grupo, g.numero)
                    );
                    const stage3Done = gStages.some(
                      (e) => e.etapa_numero === 3 && e.completada
                    );
                    if (stage3Done || gRoles3.length > 0) {
                      return (
                        <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600 tabular-nums">
                          Etapa 3 (Hipótesis): {gRoles3.length} roles ·{' '}
                          {stage3Done ? 'Enviada al profe' : 'En progreso'}
                        </div>
                      );
                    }
                    return null;
                  })()}

                  {ev && (
                    <div className="mt-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                      <span className="font-semibold text-slate-900 tabular-nums">
                        Rúbrica: {ev.promedio?.toFixed(2)}/5
                      </span>
                      {ev.notas && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{ev.notas}</span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3.5">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenGroupWorkspace({
                        grupoId: g.id,
                        grupoNumero: g.numero,
                        codigoGrupo: g.codigo_grupo || undefined,
                      })
                    }
                    className="min-h-[40px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
                  >
                    Ver pantalla del grupo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEvalGroupKey(g.key);
                      setTab('rubrica');
                    }}
                    style={{ backgroundColor: theme.softBg, color: theme.textAccent }}
                    className="min-h-[40px] flex-1 rounded-xl px-3 text-xs font-bold hover:opacity-90 transition-opacity"
                  >
                    {ev ? 'Editar rúbrica' : 'Evaluar 1–5'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 1B: Propuestas y Ganadoras de Etapa 2 */}
      {tab === 'propuestas' && (
        <div className="space-y-4">
          {propActionErr && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
              {propActionErr}
            </div>
          )}
          {propActionMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
              {propActionMsg}
            </div>
          )}

          {displayGroups
            .filter(
              (g) =>
                Boolean(g.codigo_grupo) ||
                propuestas.some((p) => matchesGroupScope(p, g.codigo_grupo, g.numero))
            )
            .map((g) => {
              const theme = getGroupTheme(g.numero);
              const gProps = propuestas.filter((p) =>
                matchesGroupScope(p, g.codigo_grupo, g.numero)
              );
              const gVotes = votosEtapa2.filter((v) =>
                matchesGroupScope(v, g.codigo_grupo, g.numero)
              );
              const { voteCounts, studentVotes, winner, isTie, needsConsensus } =
                resolveEtapa2GroupState(gProps, gVotes);

              return (
                <div
                  key={`prop-grp-${g.key}`}
                  className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-3">
                      <span
                        style={{ backgroundColor: theme.hex }}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-display text-sm font-extrabold text-white"
                      >
                        E{g.numero}
                      </span>
                      <div>
                        <h3 className="font-display text-base font-extrabold text-slate-900">
                          {g.nombre}
                        </h3>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {g.codigo_grupo || `Equipo ${g.numero}`} · {gProps.length} propuestas ·{' '}
                          {studentVotes.length}/{MAX_STUDENTS_PER_GROUP} votos
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {winner ? (
                        <span
                          style={{ backgroundColor: theme.hex }}
                          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold text-white"
                        >
                          <Award className="h-3.5 w-3.5" />
                          PROPUESTA GANADORA: {winner.titulo}
                        </span>
                      ) : isTie ? (
                        <span className="rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900">
                          Empate — el profesor puede decidir
                        </span>
                      ) : needsConsensus ? (
                        <span className="rounded-lg bg-sky-100 px-3 py-1.5 text-xs font-bold text-sky-900">
                          Consenso pendiente — todos votaron igual
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-slate-500">
                          Sin ganadora todavía
                        </span>
                      )}

                      {gVotes.length > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            setPropActionErr('');
                            setPropActionMsg('');
                            try {
                              await resetVotosGrupoEtapa2({
                                grupoNumero: g.numero,
                                codigoGrupo: g.codigo_grupo,
                              });
                              await onRefresh();
                              setPropActionMsg(
                                `Votación reiniciada para ${g.codigo_grupo || g.nombre}.`
                              );
                            } catch (err: unknown) {
                              setPropActionErr(
                                err instanceof Error
                                  ? err.message
                                  : 'Error al reiniciar votación.'
                              );
                            }
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Reiniciar votos
                        </button>
                      )}
                    </div>
                  </div>

                  {gProps.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Este grupo aún no tiene propuestas individuales subidas en Etapa 2.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {gProps.map((prop) => {
                        const isWin = winner && String(winner.id) === String(prop.id);
                        const votes = voteCounts[String(prop.id)] ?? 0;
                        const btnKey = `${g.key}-${prop.id}`;
                        return (
                          <div
                            key={prop.id}
                            style={
                              isWin
                                ? { borderColor: theme.hex, backgroundColor: theme.softBg }
                                : undefined
                            }
                            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-slate-900">
                                  {prop.nombre_alumno}
                                </span>
                                <span className="font-mono font-bold tabular-nums text-slate-700">
                                  {votes} {votes === 1 ? 'voto' : 'votos'} ·{' '}
                                  {formatCOP(prop.costo)}
                                </span>
                              </div>
                              <h4 className="font-display text-sm font-extrabold text-slate-900">
                                {prop.titulo}
                              </h4>
                              <p className="text-xs text-slate-700 leading-relaxed">
                                {prop.descripcion}
                              </p>
                              <div className="text-xs text-slate-600">
                                <strong>Materiales:</strong> {prop.materiales}
                              </div>
                              <div className="text-[11px] text-slate-600">
                                <strong>Técnica:</strong> {prop.viabilidad_tecnica} ·{' '}
                                <strong>Económica:</strong> {prop.viabilidad_economica}
                              </div>
                            </div>

                            <div className="pt-2 border-t border-slate-200">
                              {isWin ? (
                                <div
                                  style={{ color: theme.textAccent }}
                                  className="inline-flex items-center gap-1.5 text-xs font-extrabold"
                                >
                                  <CheckCircle2 className="h-4 w-4" />
                                  <span>Propuesta activa del grupo</span>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busyWinnerKey === btnKey}
                                  onClick={async () => {
                                    setBusyWinnerKey(btnKey);
                                    setPropActionErr('');
                                    setPropActionMsg('');
                                    try {
                                      await setPropuestaGanadoraToSupabase({
                                        grupoId: g.id,
                                        grupoNumero: g.numero,
                                        codigoGrupo: g.codigo_grupo,
                                        propuestaId: prop.id,
                                        propuestaTitulo: prop.titulo,
                                      });
                                      await onRefresh();
                                      setPropActionMsg(
                                        `"${prop.titulo}" marcada como ganadora de ${g.codigo_grupo || g.nombre}.`
                                      );
                                    } catch (err: unknown) {
                                      setPropActionErr(
                                        err instanceof Error
                                          ? err.message
                                          : 'No se pudo asignar la ganadora.'
                                      );
                                    } finally {
                                      setBusyWinnerKey(null);
                                    }
                                  }}
                                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-55"
                                >
                                  <Award className="h-3.5 w-3.5" />
                                  <span>
                                    {busyWinnerKey === btnKey
                                      ? 'Guardando...'
                                      : 'Declarar ganadora'}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* TAB 2: Matriz por Etapa */}
      {tab === 'etapas' && (
        <div className="space-y-5">
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Grupo</th>
                  {STAGES.map((st) => (
                    <th key={st.numero} className="px-3 py-3 text-center">
                      {st.nombreCompleto}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayGroups.map((g) => {
                  const theme = getGroupTheme(g.numero);
                  const gStages = getGroupStages(g);
                  return (
                    <tr key={g.key} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-display font-bold text-slate-900 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            style={{ backgroundColor: theme.hex }}
                            className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                          />
                          <span>{g.nombre}</span>
                        </div>
                        {g.codigo_grupo && (
                          <div className="ml-4 font-mono text-[11px] font-normal text-slate-500">
                            {g.codigo_grupo}
                          </div>
                        )}
                      </td>
                      {STAGES.map((st) => {
                        const recs = gStages.filter((e) => e.etapa_numero === st.numero);
                        const doneCount = recs.filter((e) => e.completada).length;
                        const hasAnyContent = recs.some((e) =>
                          Boolean(e.contenido || e.foto_url || (e.chat_historial?.length ?? 0) > 0)
                        );
                        const isSelected =
                          inspectCell?.groupKey === g.key &&
                          inspectCell?.etapaNumero === st.numero;

                        const label =
                          st.numero === 1 && recs.length > 0
                            ? `${recs.length} alum.`
                            : doneCount > 0
                            ? 'Lista'
                            : hasAnyContent
                            ? 'Borrador'
                            : 'Pendiente';

                        return (
                          <td key={st.numero} className="px-2 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setInspectCell({
                                  groupKey: g.key,
                                  etapaNumero: st.numero,
                                })
                              }
                              style={{
                                backgroundColor:
                                  doneCount > 0
                                    ? theme.hex
                                    : hasAnyContent
                                    ? theme.softBg
                                    : '#F8FAFC',
                                color:
                                  doneCount > 0
                                    ? '#FFFFFF'
                                    : hasAnyContent
                                    ? theme.textAccent
                                    : '#94A3B8',
                                borderColor: isSelected ? '#0F172A' : 'transparent',
                              }}
                              className="inline-flex min-h-[38px] min-w-[76px] items-center justify-center rounded-lg border-2 px-2.5 text-xs font-semibold tabular-nums transition-all"
                            >
                              {label}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Stage Inspector Panel — shows ALL student rows in Etapa 1 ("el profe ve los 4") */}
          {inspectCell && inspectedGroup && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
                    <span>{inspectedGroup.nombre}</span>
                    {inspectedGroup.codigo_grupo && (
                      <span className="inline-flex items-center gap-1 font-mono text-slate-700">
                        <KeyRound className="h-3 w-3" />
                        {inspectedGroup.codigo_grupo}
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>
                      {STAGES.find((s) => s.numero === inspectCell.etapaNumero)?.nombreCompleto}
                    </span>
                  </div>
                  <h3 className="mt-0.5 font-display text-lg font-bold text-slate-900">
                    {inspectCell.etapaNumero === 1
                      ? `Propuestas individuales de Etapa 1 (${inspectedRecords.length} alumnos)`
                      : 'Evidencia colaborativa guardada en Supabase'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectCell(null)}
                  aria-label="Cerrar detalle"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {inspectedRecords.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Este grupo todavía no ha guardado avances en esta etapa.
                </p>
              ) : (
                <div className="space-y-6">
                  {inspectedRecords.map((rec, idx) => (
                    <div
                      key={`${rec.id ?? idx}-${rec.alumno_nombre ?? idx}`}
                      className="rounded-2xl border border-slate-200 bg-slate-50/40 p-4 sm:p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                        <div className="font-display text-base font-bold text-slate-900">
                          {inspectCell.etapaNumero === 1
                            ? rec.alumno_nombre || rec.creado_por || rec.ultimo_editor || `Estudiante ${idx + 1}`
                            : 'Documento grupal'}
                        </div>
                        <span className="text-xs font-semibold text-slate-600">
                          {rec.completada ? 'Completada' : 'En progreso'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                        <div className="space-y-4">
                          <div>
                            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                              Bitácora escrita
                            </h4>
                            <p className="mt-1.5 whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-3.5 text-sm text-slate-800 leading-relaxed">
                              {rec.contenido || 'Sin texto escrito aún.'}
                            </p>
                          </div>

                          {rec.foto_url && (
                            <div>
                              <h4 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                                Foto subida
                              </h4>
                              <img
                                src={rec.foto_url}
                                alt="Evidencia del grupo"
                                referrerPolicy="no-referrer"
                                className="max-h-60 rounded-xl border border-slate-200 object-contain bg-white"
                              />
                            </div>
                          )}
                        </div>

                        <div>
                          <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                            Conversación con el Tutor Mentor ({rec.chat_historial?.length ?? 0})
                          </h4>
                          <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3.5">
                            {!rec.chat_historial?.length ? (
                              <p className="text-xs text-slate-500">
                                Sin conversaciones registradas en esta etapa.
                              </p>
                            ) : (
                              rec.chat_historial.map((m) => (
                                <div
                                  key={m.id}
                                  className="rounded-lg bg-slate-50 p-2.5 text-xs border border-slate-100"
                                >
                                  <span className="font-bold text-slate-900">
                                    {m.rol === 'mentor' ? 'Tutor Mentor' : m.alumno_nombre}:{' '}
                                  </span>
                                  <span className="text-slate-700 whitespace-pre-wrap">
                                    {m.mensaje}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Comments inside Teacher Inspector for Etapa 1 & 2 */}
                      {(inspectCell.etapaNumero === 1 || inspectCell.etapaNumero === 2) && (
                        <div className="border-t border-slate-200 pt-3 space-y-2">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>Comentarios ({rec.comentarios?.length ?? 0})</span>
                          </div>
                          {(rec.comentarios ?? []).map((c) => (
                            <div
                              key={c.id}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                            >
                              <div className="flex justify-between text-slate-500">
                                <span className="font-bold text-slate-900">
                                  {c.autor}
                                  {c.rol === 'teacher' ? ' · Profe' : ''}
                                </span>
                                <span className="tabular-nums">
                                  {new Date(c.created_at).toLocaleString('es-ES', {
                                    day: '2-digit',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </div>
                              <p className="mt-1 text-slate-700">{c.texto}</p>
                            </div>
                          ))}

                          {idx === 0 && (
                            <div className="flex items-center gap-2 pt-1">
                              <input
                                type="text"
                                value={teacherComment}
                                onChange={(e) => setTeacherComment(e.target.value)}
                                placeholder="Dejar comentario docente..."
                                className="flex-1 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
                              />
                              <button
                                type="button"
                                disabled={savingTeacherComment || !teacherComment.trim()}
                                onClick={() =>
                                  void handleAddTeacherComment(
                                    rec,
                                    inspectedGroup,
                                    inspectCell.etapaNumero
                                  )
                                }
                                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white disabled:opacity-50"
                              >
                                <Send className="h-3.5 w-3.5" />
                                <span>Comentar</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Evaluaciones con Rúbrica 1–5 y Notas */}
      {tab === 'rubrica' && selectedEvalGroup && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Group selector */}
          <div className="lg:col-span-4 space-y-2">
            <h3 className="font-display text-sm font-bold text-slate-700 mb-2">
              Selecciona grupo a evaluar
            </h3>
            {displayGroups.map((g) => {
              const theme = getGroupTheme(g.numero);
              const ev = getGroupEval(g);
              const active = evalGroupKey === g.key;
              return (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => setEvalGroupKey(g.key)}
                  style={{
                    borderColor: active ? theme.hex : '#E2E8F0',
                    backgroundColor: active ? theme.softBg : '#FFFFFF',
                  }}
                  className="flex w-full min-h-[52px] items-center justify-between rounded-xl border px-4 py-2.5 text-left transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      style={{ backgroundColor: theme.hex }}
                      className="h-3 w-3 rounded-sm shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold text-slate-900 truncate">
                        {g.nombre}
                      </div>
                      {g.codigo_grupo && (
                        <div className="font-mono text-[11px] text-slate-500">
                          {g.codigo_grupo}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-600 shrink-0 ml-2">
                    {ev?.promedio ? `${ev.promedio.toFixed(2)}/5` : 'Sin evaluar'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Rubric Form */}
          <form
            onSubmit={handleSaveEvaluacion}
            className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <ClipboardCheck
                  className="h-5 w-5"
                  style={{ color: getGroupTheme(selectedEvalGroup.numero).hex }}
                />
                <div>
                  <h2 className="font-display text-xl font-extrabold text-slate-900">
                    Rúbrica 1 a 5 · {selectedEvalGroup.nombre}
                  </h2>
                  {selectedEvalGroup.codigo_grupo && (
                    <span className="font-mono text-xs text-slate-500">
                      {selectedEvalGroup.codigo_grupo}
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right">
                <span className="text-xs text-slate-500">Promedio actual</span>
                <div className="font-mono text-2xl font-extrabold tabular-nums text-slate-900">
                  {liveAverage} / 5.00
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {RUBRIC_CRITERIA.map((crit) => {
                const value = scores[crit.key];
                const groupHex = getGroupTheme(selectedEvalGroup.numero).hex;
                return (
                  <div
                    key={crit.key}
                    className="flex flex-col gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="font-display text-sm font-bold text-slate-900">
                        {crit.label}
                      </div>
                      <div className="text-xs text-slate-600">{crit.desc}</div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {[1, 2, 3, 4, 5].map((num) => {
                        const selected = value === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() =>
                              setScores((prev) => ({
                                ...prev,
                                [crit.key]: num,
                              }))
                            }
                            style={{
                              backgroundColor: selected ? groupHex : '#FFFFFF',
                              borderColor: selected ? groupHex : '#CBD5E1',
                              color: selected ? '#FFFFFF' : '#334155',
                            }}
                            className="flex h-11 w-11 items-center justify-center rounded-xl border font-mono text-sm font-bold tabular-nums transition-all"
                          >
                            {num}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div>
              <label
                htmlFor="teacher-notes"
                className="mb-1.5 block font-display text-sm font-bold text-slate-900"
              >
                Notas y retroalimentación para el grupo
              </label>
              <textarea
                id="teacher-notes"
                rows={3}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Fortalezas observadas, sugerencias de mejora para el prototipo o la Expo..."
                className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>

            {evalError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                {evalError}
              </div>
            )}

            {evalSavedMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{evalSavedMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={savingEval}
              style={{ backgroundColor: getGroupTheme(selectedEvalGroup.numero).hex }}
              className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60 transition-opacity"
            >
              <Save className="h-5 w-5" />
              <span>
                {savingEval ? 'Guardando evaluación...' : 'Guardar evaluación en Supabase'}
              </span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
