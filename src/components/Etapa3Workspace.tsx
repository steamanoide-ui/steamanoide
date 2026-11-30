import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Database,
  HelpCircle,
  Lock,
  RefreshCw,
  Save,
  Send,
  UserCheck,
  UserPlus,
  Users,
  Vote,
} from 'lucide-react';
import {
  ETAPA3_ROLES,
  ETAPA3_SETUP_SQL,
} from '../constants/steamConfig';
import { supabase } from '../lib/supabaseClient';
import {
  castVotoEtapa3ToSupabase,
  fetchActivePropuestaEtapa3FromSupabase,
  fetchEtapa3StateFromSupabase,
  matchesGroupScope,
  resetVotosEtapa3ToSupabase,
  resolveEtapa3VotingState,
  saveHipotesisEtapa3ToSupabase,
  saveRolEtapa3ToSupabase,
  sendEtapa3ToProfeToSupabase,
} from '../lib/supabaseService';
import type {
  Etapa3RolName,
  Etapa3StatePayload,
  EtapaRecord,
  GroupTheme,
  PropuestaRecord,
  RolEtapa3Record,
  SessionUser,
  VotoEtapa2Record,
} from '../types';

interface Etapa3WorkspaceProps {
  grupoId?: string | number;
  grupoNumero: number;
  activeCode: string;
  theme: GroupTheme;
  session: SessionUser;
  stage1Rows: EtapaRecord[];
  stage2Record?: EtapaRecord;
  stage3Record?: EtapaRecord;
  propuestas: PropuestaRecord[];
  votosEtapa2: VotoEtapa2Record[];
  rolesEtapa3: RolEtapa3Record[];
  etapa3MissingTables?: string[];
  onDataUpdated: () => Promise<void>;
  onGoToStage?: (stageNum: number) => void;
}

export function Etapa3Workspace({
  grupoId,
  grupoNumero,
  activeCode,
  theme,
  session,
  stage1Rows,
  stage3Record,
  propuestas,
  rolesEtapa3,
  etapa3MissingTables = [],
  onDataUpdated,
  onGoToStage,
}: Etapa3WorkspaceProps) {
  const groupRoles = rolesEtapa3.filter((r) =>
    matchesGroupScope(r, activeCode, grupoNumero)
  );

  // Strictly read propuesta_activa = true from public.propuestas for [grupo actual]
  const cachedActivePropuesta =
    propuestas.find(
      (p) =>
        matchesGroupScope(p, activeCode, grupoNumero) &&
        p.propuesta_activa === true
    ) ?? null;

  const [activePropuesta, setActivePropuesta] = useState<PropuestaRecord | null>(
    cachedActivePropuesta
  );
  const [loadingActivePropuesta, setLoadingActivePropuesta] = useState(true);

  const stage1Summary = stage1Rows
    .map((e) => e.contenido?.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(' | ');

  const effectiveWinner = activePropuesta;
  const derivedPreguntaEtapa2 = effectiveWinner
    ? `${effectiveWinner.titulo}${
        effectiveWinner.descripcion ? ` — ${effectiveWinner.descripcion}` : ''
      }`
    : '';

  const [studentNameInput, setStudentNameInput] = useState(session.nombre);
  const activeStudentName = studentNameInput.trim() || session.nombre.trim();

  const [supernumerarioMode, setSupernumerarioMode] = useState(false);
  const [roleBusy, setRoleBusy] = useState<string | null>(null);
  const [roleMsg, setRoleMsg] = useState('');
  const [roleErr, setRoleErr] = useState('');

  const [etapa3State, setEtapa3State] = useState<Etapa3StatePayload>({
    preguntaEtapa2: '',
    hipotesisPorRol: {},
    votosPorEstudiante: {},
    ganadoraRol: '',
    enviadoProfe: false,
  });
  const [preguntaEditable, setPreguntaEditable] = useState('');
  const [draftsByRol, setDraftsByRol] = useState<Record<Etapa3RolName, string>>({
    LÍDER: '',
    ADMINISTRADOR: '',
    REDACTOR: '',
    COMUNICADOR: '',
  });
  const [savingHypRol, setSavingHypRol] = useState<Etapa3RolName | null>(null);
  const [hypMsg, setHypMsg] = useState('');
  const [hypErr, setHypErr] = useState('');

  // Asesor state per role cuadro
  const [asesorLoadingRol, setAsesorLoadingRol] = useState<Etapa3RolName | null>(null);
  const [asesorReplyByRol, setAsesorReplyByRol] = useState<
    Partial<Record<Etapa3RolName, string>>
  >({});
  const [asesorErrByRol, setAsesorErrByRol] = useState<
    Partial<Record<Etapa3RolName, string>>
  >({});

  // Voting & Send to teacher state
  const [votingRolBusy, setVotingRolBusy] = useState<Etapa3RolName | null>(null);
  const [voteMsg, setVoteMsg] = useState('');
  const [voteErr, setVoteErr] = useState('');
  const [sendingToProfe, setSendingToProfe] = useState(false);
  const [sendErr, setSendErr] = useState('');
  const [sendMsg, setSendMsg] = useState('');

  // SQL helper
  const [showSql, setShowSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const loadActiveWinner = async () => {
    setLoadingActivePropuesta(true);
    try {
      const winner = await fetchActivePropuestaEtapa3FromSupabase({
        grupoNumero,
        codigoGrupo: activeCode,
      });
      setActivePropuesta(winner);
      if (winner) {
        const winnerPregunta = `${winner.titulo}${
          winner.descripcion ? ` — ${winner.descripcion}` : ''
        }`;
        setPreguntaEditable((prev) => prev.trim() || winnerPregunta);
      } else {
        setPreguntaEditable('');
      }
    } catch {
      setActivePropuesta(cachedActivePropuesta);
    } finally {
      setLoadingActivePropuesta(false);
    }
  };

  const loadEtapa3State = async () => {
    const [loaded, winner] = await Promise.all([
      fetchEtapa3StateFromSupabase({
        grupoId,
        grupoNumero,
        codigoGrupo: activeCode,
        rolesRows: groupRoles,
      }),
      fetchActivePropuestaEtapa3FromSupabase({
        grupoNumero,
        codigoGrupo: activeCode,
      }).catch(() => cachedActivePropuesta),
    ]);
    setActivePropuesta(winner);
    setLoadingActivePropuesta(false);
    setEtapa3State(loaded);
    const winnerText = winner
      ? `${winner.titulo}${winner.descripcion ? ` — ${winner.descripcion}` : ''}`
      : '';
    setPreguntaEditable(winnerText);
    setDraftsByRol({
      LÍDER: loaded.hipotesisPorRol['LÍDER']?.hipotesis || '',
      ADMINISTRADOR: loaded.hipotesisPorRol['ADMINISTRADOR']?.hipotesis || '',
      REDACTOR: loaded.hipotesisPorRol['REDACTOR']?.hipotesis || '',
      COMUNICADOR: loaded.hipotesisPorRol['COMUNICADOR']?.hipotesis || '',
    });
  };

  useEffect(() => {
    void loadEtapa3State();
  }, [
    activeCode,
    grupoNumero,
    stage3Record?.updated_at,
    rolesEtapa3.length,
    propuestas.length,
  ]);

  // Realtime sync for roles_etapa3, etapas, and propuestas across group devices
  useEffect(() => {
    const channel = supabase
      .channel(`etapa3-sync-${activeCode || grupoNumero}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'roles_etapa3' },
        () => {
          void onDataUpdated();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'etapas' },
        () => {
          void onDataUpdated();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'propuestas' },
        () => {
          void loadActiveWinner();
          void onDataUpdated();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeCode, grupoNumero]);

  useEffect(() => {
    setStudentNameInput(session.nombre);
  }, [session.nombre, activeCode, grupoNumero]);

  const myRoleRecord = groupRoles.find(
    (r) => r.estudiante.trim().toLowerCase() === activeStudentName.toLowerCase()
  );

  const hasChosenRole = Boolean(myRoleRecord?.rol_principal);
  const canAccessActivity32 = session.role === 'teacher' || hasChosenRole;

  const isLeader =
    myRoleRecord?.rol_principal === 'LÍDER' || myRoleRecord?.rol_extra === 'LÍDER';

  const getRoleOwner = (rol: Etapa3RolName) => {
    const asPrincipal = groupRoles.find((r) => r.rol_principal === rol);
    if (asPrincipal) {
      return {
        estudiante: asPrincipal.estudiante,
        esSupernumerario: false,
      };
    }
    const asExtra = groupRoles.find((r) => r.rol_extra === rol);
    if (asExtra) {
      return {
        estudiante: asExtra.estudiante,
        esSupernumerario: true,
      };
    }
    return null;
  };

  const effectivePreguntaEtapa2 = effectiveWinner
    ? preguntaEditable.trim() || derivedPreguntaEtapa2
    : '';

  const handleSelectRole = async (rol: Etapa3RolName) => {
    setRoleErr('');
    setRoleMsg('');
    if (activeStudentName.length < 2) {
      setRoleErr('Escribe tu nombre completo antes de elegir tu rol.');
      return;
    }

    const owner = getRoleOwner(rol);
    if (
      owner &&
      owner.estudiante.trim().toLowerCase() !== activeStudentName.toLowerCase()
    ) {
      setRoleErr(`Ya ocupado por ${owner.estudiante}`);
      return;
    }

    setRoleBusy(rol);
    try {
      if (supernumerarioMode) {
        if (!myRoleRecord?.rol_principal) {
          setRoleErr('Primero elige tu rol principal antes de tomar un 2.º rol.');
          return;
        }
        if (myRoleRecord.rol_principal === rol) {
          setRoleErr('Ese ya es tu rol principal. Elige otro rol disponible.');
          return;
        }
        await saveRolEtapa3ToSupabase({
          grupoNumero,
          codigoGrupo: activeCode,
          estudiante: activeStudentName,
          rolExtra: rol,
          esSupernumerario: true,
        });
        setSupernumerarioMode(false);
        setRoleMsg(
          `Supernumerario activado: ahora tienes ${myRoleRecord.rol_principal} y ${rol}.`
        );
      } else {
        await saveRolEtapa3ToSupabase({
          grupoNumero,
          codigoGrupo: activeCode,
          estudiante: activeStudentName,
          rolPrincipal: rol,
        });
        setRoleMsg(`Rol guardado en Supabase: ${activeStudentName} es ${rol}.`);
      }
      await onDataUpdated();
    } catch (err: unknown) {
      setRoleErr(
        err instanceof Error ? err.message : 'No se pudo guardar el rol en Supabase.'
      );
    } finally {
      setRoleBusy(null);
    }
  };

  const handleClearExtraRole = async () => {
    if (!myRoleRecord?.rol_principal) return;
    setRoleErr('');
    setRoleMsg('');
    setRoleBusy('CLEAR_EXTRA');
    try {
      await saveRolEtapa3ToSupabase({
        grupoNumero,
        codigoGrupo: activeCode,
        estudiante: activeStudentName,
        rolPrincipal: myRoleRecord.rol_principal,
        rolExtra: '',
        esSupernumerario: false,
      });
      setSupernumerarioMode(false);
      setRoleMsg('Se quitó el rol extra de Supernumerario.');
      await onDataUpdated();
    } catch (err: unknown) {
      setRoleErr(
        err instanceof Error ? err.message : 'No se pudo actualizar el rol extra.'
      );
    } finally {
      setRoleBusy(null);
    }
  };

  const handleSaveHipotesis = async (rol: Etapa3RolName) => {
    setHypErr('');
    setHypMsg('');
    const text = (draftsByRol[rol] || '').trim();
    if (!text) {
      setHypErr(`Escribe la hipótesis del rol ${rol} antes de guardar.`);
      return;
    }

    setSavingHypRol(rol);
    try {
      const next = await saveHipotesisEtapa3ToSupabase({
        grupoId,
        grupoNumero,
        codigoGrupo: activeCode,
        estudiante: activeStudentName,
        rol,
        esSupernumerario: myRoleRecord?.rol_extra === rol,
        hipotesis: text,
        preguntaEtapa2: effectivePreguntaEtapa2,
        currentState: etapa3State,
        stage3Record,
        rolesRows: groupRoles,
      });
      setEtapa3State(next);
      setHypMsg(
        `Hipótesis de ${rol} guardada y copiada automáticamente como tu aporte en 3.3.`
      );
      await onDataUpdated();
    } catch (err: unknown) {
      setHypErr(
        err instanceof Error ? err.message : 'No se pudo guardar la hipótesis.'
      );
    } finally {
      setSavingHypRol(null);
    }
  };

  const handleAskAsesor = async (rol: Etapa3RolName) => {
    if (!effectiveWinner) {
      setAsesorErrByRol((prev) => ({
        ...prev,
        [rol]: 'Todavía no hay ganadora, vuelve a Etapa 2 y vota',
      }));
      return;
    }

    setAsesorLoadingRol(rol);
    setAsesorErrByRol((prev) => ({ ...prev, [rol]: '' }));
    const owner = getRoleOwner(rol);
    const winningProposalContext = `PROPUESTA GANADORA: ${effectiveWinner.titulo}${
      effectiveWinner.descripcion ? ` — ${effectiveWinner.descripcion}` : ''
    }${
      preguntaEditable.trim() &&
      preguntaEditable.trim() !== derivedPreguntaEtapa2
        ? ` | Enfoque del grupo: ${preguntaEditable.trim()}`
        : ''
    }`;

    try {
      const res = await fetch('/api/mentor-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Ayúdame como Asesor a preparar mi hipótesis del rol ${rol} en formato "Si... entonces... porque..." usando la propuesta ganadora "${effectiveWinner.titulo}".`,
          etapaNumero: 3,
          etapaTitulo: 'Hipótesis',
          grupoNumero,
          codigoGrupo: activeCode,
          alumnoNombre: owner?.estudiante || activeStudentName,
          asesorEtapa3: {
            rol,
            estudiante: owner?.estudiante || activeStudentName,
            preguntaEtapa2: winningProposalContext,
            problemaEtapa1: stage1Summary,
            borradorHipotesis: draftsByRol[rol] || '',
          },
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await res.json()) as { reply?: string; error?: string })
        : {};

      if (!res.ok || !data.reply) {
        throw new Error(
          data.error || 'No se pudo obtener ayuda del Asesor en este momento.'
        );
      }

      setAsesorReplyByRol((prev) => ({ ...prev, [rol]: data.reply }));
    } catch (err: unknown) {
      setAsesorErrByRol((prev) => ({
        ...prev,
        [rol]:
          err instanceof Error
            ? err.message
            : 'No pudimos conectar con el Asesor. Intenta nuevamente.',
      }));
    } finally {
      setAsesorLoadingRol(null);
    }
  };

  const handleVoteHypothesis = async (rolElegido: Etapa3RolName) => {
    setVoteErr('');
    setVoteMsg('');
    setVotingRolBusy(rolElegido);
    try {
      const next = await castVotoEtapa3ToSupabase({
        grupoId,
        grupoNumero,
        codigoGrupo: activeCode,
        estudiante: activeStudentName,
        rolElegido,
        currentState: etapa3State,
        stage3Record,
        rolesRows: groupRoles,
      });
      setEtapa3State(next);
      setVoteMsg(`Voto registrado por la hipótesis de ${rolElegido}.`);
      await onDataUpdated();
    } catch (err: unknown) {
      setVoteErr(
        err instanceof Error ? err.message : 'No se pudo registrar el voto.'
      );
    } finally {
      setVotingRolBusy(null);
    }
  };

  const handleResetEtapa3Votes = async () => {
    setVoteErr('');
    setVoteMsg('');
    try {
      const nextState = await resetVotosEtapa3ToSupabase({
        grupoId,
        grupoNumero,
        codigoGrupo: activeCode,
        actorName: activeStudentName,
        currentState: etapa3State,
        stage3Record,
        rolesRows: groupRoles,
      });
      setEtapa3State(nextState);
      setVoteMsg('Votación reiniciada. Pueden votar de nuevo.');
      await onDataUpdated();
    } catch (err: unknown) {
      setVoteErr(
        err instanceof Error ? err.message : 'No se pudo reiniciar la votación.'
      );
    }
  };

  const handleSendToProfe = async () => {
    setSendErr('');
    setSendMsg('');
    setSendingToProfe(true);
    try {
      const next = await sendEtapa3ToProfeToSupabase({
        grupoId,
        grupoNumero,
        codigoGrupo: activeCode,
        estudiante: activeStudentName,
        currentState: etapa3State,
        stage3Record,
        rolesRows: groupRoles,
      });
      setEtapa3State(next);
      setSendMsg('Etapa 3 enviada al profe y marcada como completada.');
      await onDataUpdated();
    } catch (err: unknown) {
      setSendErr(
        err instanceof Error ? err.message : 'No se pudo enviar la Etapa 3 al profe.'
      );
    } finally {
      setSendingToProfe(false);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(ETAPA3_SETUP_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2200);
    } catch {
      // ignore
    }
  };

  const votingState = resolveEtapa3VotingState(etapa3State, groupRoles);
  const myVote =
    etapa3State.votosPorEstudiante[activeStudentName.toLowerCase()] || null;
  const winnerEntry = votingState.winnerRol
    ? etapa3State.hipotesisPorRol[votingState.winnerRol]
    : undefined;

  return (
    <div className="space-y-6 border-t border-slate-100 pt-5">
      {/* Missing roles_etapa3 table notice (non-blocking) */}
      {etapa3MissingTables.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-slate-900 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Falta crear la tabla roles_etapa3 en Supabase
                </h3>
                <p className="mt-0.5 text-xs text-slate-700 leading-relaxed">
                  Ejecuta este SQL en tu Supabase SQL Editor para guardar roles, supernumerario e hipótesis de Etapa 3.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowSql((p) => !p)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 text-xs font-semibold text-slate-900"
              >
                <Database className="h-3.5 w-3.5" />
                {showSql ? 'Ocultar SQL' : 'Ver SQL Etapa 3'}
              </button>
              <button
                type="button"
                onClick={() => void onDataUpdated()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Verificar
              </button>
            </div>
          </div>

          {showSql && (
            <div className="border-t border-amber-200 pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Pega en Supabase · SQL Editor y presiona Run
                </span>
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800"
                >
                  {copiedSql ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedSql ? 'Copiado' : 'Copiar SQL'}
                </button>
              </div>
              <pre className="max-h-56 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
                {ETAPA3_SETUP_SQL}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Sent to teacher banner */}
      {etapa3State.enviadoProfe && (
        <div
          style={{ backgroundColor: theme.softBg, borderColor: theme.hex }}
          className="rounded-2xl border-2 p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0" style={{ color: theme.hex }} />
            <div>
              <div className="font-display text-sm font-extrabold text-slate-900">
                Etapa 3 enviada al profe
              </div>
              <p className="text-xs text-slate-700">
                Enviada por {etapa3State.enviadoPor || 'LÍDER'} · Hipótesis ganadora:{' '}
                <strong>{etapa3State.ganadoraRol || votingState.winnerRol}</strong>
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-bold text-slate-700">
            Completada
          </span>
        </div>
      )}

      {/* ACTIVIDAD 3.1 - ELEGIR ROL */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <span
              style={{ color: theme.textAccent }}
              className="font-mono text-xs font-bold uppercase tracking-wide"
            >
              Actividad 3.1 · Organización del equipo
            </span>
            <h3 className="font-display text-lg font-extrabold text-slate-900">
              ACTIVIDAD 3.1 - ELEGIR ROL
            </h3>
          </div>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {groupRoles.length} integrantes con rol
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-7">
            <label
              htmlFor="etapa3-student-name"
              className="mb-1.5 block text-xs font-bold text-slate-800"
            >
              Tu nombre completo (estudiante)
            </label>
            <input
              id="etapa3-student-name"
              type="text"
              value={studentNameInput}
              onChange={(e) => setStudentNameInput(e.target.value)}
              placeholder="Escribe tu nombre y luego pica tu rol..."
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-5 flex flex-wrap gap-2">
            {myRoleRecord?.rol_principal && !myRoleRecord.rol_extra && (
              <button
                type="button"
                onClick={() => {
                  setRoleErr('');
                  setRoleMsg('');
                  setSupernumerarioMode((prev) => !prev);
                }}
                style={
                  supernumerarioMode
                    ? { backgroundColor: theme.hex, color: '#FFFFFF' }
                    : undefined
                }
                className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                  supernumerarioMode
                    ? 'border-transparent'
                    : 'border-slate-300 bg-slate-50 text-slate-900 hover:bg-slate-100'
                }`}
              >
                <UserPlus className="h-4 w-4 shrink-0" />
                <span>
                  {supernumerarioMode
                    ? 'Elige tu 2.º rol abajo'
                    : 'SUPERNUMERARIO / TOMAR OTRO ROL'}
                </span>
              </button>
            )}

            {myRoleRecord?.es_supernumerario && myRoleRecord.rol_extra && (
              <button
                type="button"
                onClick={() => void handleClearExtraRole()}
                disabled={roleBusy === 'CLEAR_EXTRA'}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <span>
                  Supernumerario: {myRoleRecord.rol_principal} + {myRoleRecord.rol_extra} (Quitar 2.º rol)
                </span>
              </button>
            )}
          </div>
        </div>

        {supernumerarioMode && (
          <div
            style={{ backgroundColor: theme.softBg, borderColor: theme.softBorder }}
            className="rounded-xl border px-3.5 py-2.5 text-xs text-slate-800"
          >
            <strong>Modo Supernumerario:</strong> Si alguien del grupo no trabaja, elige un 2.º rol disponible abajo para asumir también esa hipótesis.
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ETAPA3_ROLES.map((roleDef) => {
            const owner = getRoleOwner(roleDef.id);
            const isMinePrimary = myRoleRecord?.rol_principal === roleDef.id;
            const isMineExtra = myRoleRecord?.rol_extra === roleDef.id;
            const isMine = isMinePrimary || isMineExtra;
            const occupiedByOther =
              Boolean(owner) &&
              owner!.estudiante.trim().toLowerCase() !== activeStudentName.toLowerCase();

            return (
              <button
                key={roleDef.id}
                type="button"
                disabled={roleBusy === roleDef.id || (occupiedByOther && !supernumerarioMode)}
                onClick={() => void handleSelectRole(roleDef.id)}
                style={
                  isMine
                    ? { backgroundColor: theme.softBg, borderColor: theme.hex }
                    : undefined
                }
                className={`flex min-h-[76px] flex-col justify-between rounded-xl border p-3.5 text-left transition-colors ${
                  isMine
                    ? 'border-2'
                    : occupiedByOther
                    ? 'border-slate-200 bg-slate-50 opacity-85'
                    : 'border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="font-display text-sm font-extrabold text-slate-900">
                    {roleDef.label}
                  </span>
                  {isMine ? (
                    <span
                      style={{ color: theme.textAccent }}
                      className="inline-flex items-center gap-1 text-xs font-bold"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      {isMineExtra ? 'Tu 2.º rol' : 'Tu rol'}
                    </span>
                  ) : occupiedByOther ? (
                    <span className="text-xs font-semibold text-amber-800">
                      Ya ocupado por {owner?.estudiante}
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-emerald-700">
                      {roleBusy === roleDef.id ? 'Guardando...' : 'Disponible'}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-600 leading-snug">
                  {roleDef.enfoque}
                </p>
              </button>
            );
          })}
        </div>

        {roleErr && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800">
            {roleErr}
          </div>
        )}
        {roleMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
            {roleMsg}
          </div>
        )}
      </section>

      {/* Gate: Sin rol no se pasa a 3.2 */}
      {!canAccessActivity32 ? (
        <div className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-5 flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-slate-600" />
          <div>
            <h4 className="font-display text-sm font-extrabold text-slate-900">
              Sin rol no se pasa a 3.2
            </h4>
            <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
              Escribe tu nombre en la Actividad 3.1 y selecciona tu rol (LÍDER, ADMINISTRADOR, REDACTOR o COMUNICADOR) para desbloquear la Actividad 3.2 y la Actividad 3.3.
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* ACTIVIDAD 3.2 - GENERAR 4 HIPÓTESIS CON ASESOR */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <span
                  style={{ color: theme.textAccent }}
                  className="font-mono text-xs font-bold uppercase tracking-wide"
                >
                  Actividad 3.2 · Construcción guiada con formato "Si... entonces... porque..."
                </span>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  ACTIVIDAD 3.2 - GENERAR 4 HIPÓTESIS CON ASESOR
                </h3>
              </div>
              {myRoleRecord?.es_supernumerario && myRoleRecord.rol_extra && (
                <span
                  style={{ color: theme.textAccent }}
                  className="text-xs font-bold"
                >
                  Supernumerario: 2 cuadros habilitados ({myRoleRecord.rol_principal} y {myRoleRecord.rol_extra})
                </span>
              )}
            </div>

            {/* Propuesta Ganadora de Etapa 2 (propuesta_activa = true) */}
            {effectiveWinner ? (
              <div
                style={{ backgroundColor: theme.softBg, borderColor: theme.hex }}
                className="rounded-xl border-2 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Award className="h-5 w-5 shrink-0" style={{ color: theme.hex }} />
                    <span className="font-display text-sm sm:text-base font-extrabold text-slate-900">
                      PROPUESTA GANADORA: {effectiveWinner.titulo}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-slate-600">
                    Autor: {effectiveWinner.nombre_alumno}
                  </span>
                </div>
                {effectiveWinner.descripcion && (
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                    {effectiveWinner.descripcion}
                  </p>
                )}
                <div className="pt-1">
                  <label
                    htmlFor="etapa3-pregunta-editable"
                    className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-700"
                  >
                    Pregunta / Enfoque para el Asesor
                  </label>
                  <textarea
                    id="etapa3-pregunta-editable"
                    rows={2}
                    value={preguntaEditable}
                    onChange={(e) => setPreguntaEditable(e.target.value)}
                    placeholder="Propuesta ganadora de la Etapa 2..."
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-sm font-medium text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-display text-sm font-extrabold text-amber-950">
                      {loadingActivePropuesta
                        ? 'Buscando propuesta ganadora del grupo...'
                        : 'Todavía no hay ganadora, vuelve a Etapa 2 y vota'}
                    </p>
                    <p className="mt-0.5 text-xs text-amber-900">
                      El Asesor necesita la propuesta ganadora activa de la Etapa 2 para guiar las hipótesis.
                    </p>
                  </div>
                </div>
                {onGoToStage && !loadingActivePropuesta && (
                  <button
                    type="button"
                    onClick={() => onGoToStage(2)}
                    className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    Volver a Etapa 2
                  </button>
                )}
              </div>
            )}

            {myRoleRecord?.es_supernumerario && myRoleRecord.rol_extra && (
              <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-medium text-sky-950">
                Como eres <strong>Supernumerario</strong>, tienes habilitados <strong>tus 2 cuadros</strong> para escribir la hipótesis de <strong>{myRoleRecord.rol_principal}</strong> y de <strong>{myRoleRecord.rol_extra}</strong>.
              </div>
            )}

            {/* 4 cuadros: uno por rol */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {ETAPA3_ROLES.map((roleDef) => {
                const owner = getRoleOwner(roleDef.id);
                const isMyPrincipal = myRoleRecord?.rol_principal === roleDef.id;
                const isMyExtra = myRoleRecord?.rol_extra === roleDef.id;
                const canEditThisBox = isMyPrincipal || isMyExtra;
                const savedEntry = etapa3State.hipotesisPorRol[roleDef.id];
                const draftVal = draftsByRol[roleDef.id] || '';
                const asesorReply = asesorReplyByRol[roleDef.id];
                const asesorErr = asesorErrByRol[roleDef.id];

                return (
                  <div
                    key={`box-${roleDef.id}`}
                    style={
                      canEditThisBox
                        ? { borderColor: theme.hex, backgroundColor: '#FFFFFF' }
                        : undefined
                    }
                    className={`flex flex-col justify-between rounded-2xl border p-4 space-y-3 ${
                      canEditThisBox
                        ? 'border-2 shadow-sm'
                        : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-display text-sm font-extrabold text-slate-900">
                            {roleDef.label}
                          </div>
                          <div className="text-xs text-slate-600">
                            {owner
                              ? `${owner.estudiante}${
                                  owner.esSupernumerario ? ' · Supernumerario' : ''
                                }`
                              : savedEntry?.estudiante
                              ? savedEntry.estudiante
                              : 'Sin estudiante asignado aún'}
                          </div>
                        </div>
                        {canEditThisBox && (
                          <span
                            style={{ color: theme.textAccent }}
                            className="text-xs font-bold shrink-0"
                          >
                            {isMyExtra ? 'Tu 2.º cuadro' : 'Tu cuadro'}
                          </span>
                        )}
                      </div>

                      <textarea
                        rows={4}
                        value={draftVal}
                        disabled={!canEditThisBox}
                        onChange={(e) =>
                          setDraftsByRol((prev) => ({
                            ...prev,
                            [roleDef.id]: e.target.value,
                          }))
                        }
                        placeholder='Si [hacemos o cambiamos esto], entonces [pasará este resultado medible], porque [razón científica o técnica]...'
                        className={`w-full rounded-xl border p-3 text-sm leading-relaxed focus:outline-none ${
                          canEditThisBox
                            ? 'border-slate-300 bg-white text-slate-900 focus:border-slate-900'
                            : 'border-slate-200 bg-slate-100/70 text-slate-600 cursor-not-allowed'
                        }`}
                      />

                      <div className="text-[11px] text-slate-500">
                        Formato obligatorio: <strong>Si... entonces... porque...</strong>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-1">
                      <div className="flex flex-col gap-2">
                        {canEditThisBox && (
                          <button
                            type="button"
                            disabled={savingHypRol === roleDef.id || !draftVal.trim()}
                            onClick={() => void handleSaveHipotesis(roleDef.id)}
                            style={{ backgroundColor: theme.hex }}
                            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-3.5 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
                          >
                            <Save className="h-3.5 w-3.5" />
                            <span>
                              {savingHypRol === roleDef.id
                                ? 'Guardando...'
                                : `Guardar hipótesis (${roleDef.label})`}
                            </span>
                          </button>
                        )}

                        {/* OPCIÓN ASESOR en CADA cuadro */}
                        <button
                          type="button"
                          disabled={asesorLoadingRol === roleDef.id}
                          onClick={() => void handleAskAsesor(roleDef.id)}
                          className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                        >
                          <HelpCircle
                            className="h-4 w-4 shrink-0"
                            style={{ color: theme.hex }}
                          />
                          <span>
                            {asesorLoadingRol === roleDef.id
                              ? 'Consultando al Asesor...'
                              : '¿Necesitas ayuda? Pregúntale al Asesor'}
                          </span>
                        </button>
                      </div>

                      {asesorErr && (
                        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                          {asesorErr}
                        </div>
                      )}

                      {asesorReply && (
                        <div
                          style={{
                            backgroundColor: theme.softBg,
                            borderColor: theme.softBorder,
                          }}
                          className="rounded-xl border p-3 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed"
                        >
                          <div className="mb-1 font-display font-bold text-slate-900">
                            Opción Asesor · Ayuda para {roleDef.label}
                          </div>
                          {asesorReply}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {hypErr && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800">
                {hypErr}
              </div>
            )}
            {hypMsg && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                {hypMsg}
              </div>
            )}
          </section>

          {/* ACTIVIDAD 3.3 - APORTE Y VOTACIÓN */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <span
                  style={{ color: theme.textAccent }}
                  className="font-mono text-xs font-bold uppercase tracking-wide"
                >
                  Actividad 3.3 · Tarea / Aporte al proyecto y elección grupal
                </span>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  ACTIVIDAD 3.3 - APORTE Y VOTACIÓN
                </h3>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 tabular-nums">
                <Users className="h-4 w-4 text-slate-400" />
                <span>
                  {
                    ETAPA3_ROLES.filter((r) =>
                      Boolean(etapa3State.hipotesisPorRol[r.id]?.hipotesis?.trim())
                    ).length
                  }{' '}
                  de 4 aportes listos
                </span>
              </div>
            </div>

            {/* Automatic copy of each student's hypothesis as their Task / Contribution */}
            <div className="space-y-2.5">
              <h4 className="font-display text-sm font-bold text-slate-900">
                Tarea / Aporte al proyecto (copiado automáticamente desde 3.2)
              </h4>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {ETAPA3_ROLES.map((roleDef) => {
                  const entry = etapa3State.hipotesisPorRol[roleDef.id];
                  const owner = getRoleOwner(roleDef.id);
                  const authorName =
                    entry?.estudiante || owner?.estudiante || 'Pendiente';
                  const hasText = Boolean(entry?.hipotesis?.trim());

                  return (
                    <div
                      key={`aporte-${roleDef.id}`}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                        <span className="font-bold text-slate-900">
                          {authorName}
                        </span>
                        <span
                          style={{ color: theme.textAccent }}
                          className="font-mono font-bold"
                        >
                          {roleDef.label}
                          {entry?.esSupernumerario || owner?.esSupernumerario
                            ? ' · Supernumerario'
                            : ''}
                        </span>
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                        {hasText
                          ? entry?.hipotesis
                          : 'Aún no ha guardado su hipótesis en la Actividad 3.2.'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Voting across the 4 hypotheses */}
            <div className="border-t border-slate-200 pt-5 space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h4 className="font-display text-base font-extrabold text-slate-900">
                    VOTACIÓN: elijan cuál de las 4 hipótesis trabajarán
                  </h4>
                  <p className="text-xs text-slate-600 tabular-nums">
                    Votos registrados: {votingState.votes.length} de{' '}
                    {votingState.activeMembersCount} integrantes
                    {votingState.votes.length > 0 &&
                      ` (${votingState.votes.map((v) => v.estudiante).join(', ')})`}
                  </p>
                </div>

                {votingState.votes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleResetEtapa3Votes()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 self-start"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Reiniciar votación</span>
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {ETAPA3_ROLES.map((roleDef) => {
                  const entry = etapa3State.hipotesisPorRol[roleDef.id];
                  const owner = getRoleOwner(roleDef.id);
                  const votes = votingState.voteCounts[roleDef.id] ?? 0;
                  const votedForThis = myVote?.rolElegido === roleDef.id;
                  const hasHypothesis = Boolean(entry?.hipotesis?.trim());
                  const isWinner =
                    votingState.allVoted &&
                    !votingState.isTie &&
                    votingState.winnerRol === roleDef.id;

                  return (
                    <div
                      key={`vote3-${roleDef.id}`}
                      style={
                        isWinner
                          ? { borderColor: theme.hex, backgroundColor: theme.softBg }
                          : undefined
                      }
                      className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-display font-extrabold text-slate-900">
                            {roleDef.label}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-slate-700">
                            {entry?.estudiante || owner?.estudiante || 'Sin autor'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-bold tabular-nums text-slate-800">
                            {votes} {votes === 1 ? 'voto' : 'votos'}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-700">
                          {entry?.hipotesis?.trim() || 'Sin hipótesis guardada todavía.'}
                        </p>
                      </div>

                      {session.role === 'student' && (
                        <button
                          type="button"
                          disabled={
                            !hasHypothesis ||
                            votedForThis ||
                            votingRolBusy === roleDef.id
                          }
                          onClick={() => void handleVoteHypothesis(roleDef.id)}
                          style={
                            votedForThis
                              ? { backgroundColor: theme.hex, color: '#FFFFFF' }
                              : undefined
                          }
                          className={`inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors ${
                            votedForThis
                              ? 'cursor-default'
                              : hasHypothesis
                              ? 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                              : 'border border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          <Vote className="h-3.5 w-3.5" />
                          <span>
                            {votedForThis
                              ? 'Tu voto'
                              : votingRolBusy === roleDef.id
                              ? 'Votando...'
                              : 'Votar'}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {voteErr && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800">
                  {voteErr}
                </div>
              )}
              {voteMsg && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                  {voteMsg}
                </div>
              )}

              {/* Tie alert */}
              {votingState.isTie && votingState.votes.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs font-semibold text-amber-950">
                  Hay empate entre {votingState.tiedRoles.join(' y ')}. Cambien un voto o reinicien la votación para elegir la hipótesis ganadora.
                </div>
              )}

              {/* Winning hypothesis result */}
              {votingState.winnerRol && (
                <div
                  style={{ borderColor: theme.hex, backgroundColor: theme.softBg }}
                  className="rounded-2xl border-2 p-4 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <Award className="h-5 w-5 shrink-0" style={{ color: theme.hex }} />
                    <h4 className="font-display text-base font-extrabold text-slate-900">
                      Hipótesis ganadora para trabajar
                    </h4>
                  </div>
                  <div className="text-xs font-bold text-slate-700">
                    Rol: {votingState.winnerRol} · Autor:{' '}
                    {winnerEntry?.estudiante ||
                      getRoleOwner(votingState.winnerRol)?.estudiante ||
                      'Equipo'}{' '}
                    · {votingState.voteCounts[votingState.winnerRol]} votos
                  </div>
                  <p className="rounded-xl border border-slate-200 bg-white p-3 text-sm font-medium text-slate-900">
                    {winnerEntry?.hipotesis || 'Hipótesis seleccionada por el equipo.'}
                  </p>
                </div>
              )}

              {/* ENVIAR AL PROFE — solo el LÍDER cuando ya votaron */}
              <div className="border-t border-slate-200 pt-4 space-y-3">
                {sendErr && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800">
                    {sendErr}
                  </div>
                )}
                {sendMsg && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                    {sendMsg}
                  </div>
                )}

                {session.role === 'student' && (
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-slate-600">
                      {!isLeader
                        ? 'Solo el estudiante con rol LÍDER puede presionar ENVIAR AL PROFE cuando ya votaron.'
                        : !votingState.allVoted
                        ? 'Falta que voten todos los integrantes del grupo para habilitar ENVIAR AL PROFE.'
                        : votingState.isTie
                        ? 'Desempaten la votación para poder enviar al profe.'
                        : 'Todo listo: como LÍDER ya puedes enviar la Etapa 3 al profe.'}
                    </p>

                    <button
                      type="button"
                      disabled={
                        !isLeader ||
                        !votingState.allVoted ||
                        votingState.isTie ||
                        !votingState.winnerRol ||
                        sendingToProfe
                      }
                      onClick={() => void handleSendToProfe()}
                      style={
                        isLeader &&
                        votingState.allVoted &&
                        !votingState.isTie &&
                        votingState.winnerRol
                          ? { backgroundColor: theme.hex }
                          : undefined
                      }
                      className={`inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm font-extrabold transition-all ${
                        isLeader &&
                        votingState.allVoted &&
                        !votingState.isTie &&
                        votingState.winnerRol
                          ? 'text-white shadow-sm hover:opacity-95'
                          : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <Send className="h-4 w-4" />
                      <span>
                        {sendingToProfe
                          ? 'Enviando al profe...'
                          : etapa3State.enviadoProfe
                          ? 'ACTUALIZAR ENVÍO AL PROFE'
                          : 'ENVIAR AL PROFE'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
