import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Edit3,
  Image as ImageIcon,
  Lock,
  RefreshCw,
  Save,
  Trash2,
  Users,
  Vote,
} from 'lucide-react';
import { ETAPA2_SETUP_SQL, MAX_STUDENTS_PER_GROUP } from '../constants/steamConfig';
import { supabase } from '../lib/supabaseClient';
import {
  castVotoEtapa2ToSupabase,
  compressAndUploadPhoto,
  matchesGroupScope,
  resetVotosGrupoEtapa2,
  resolveEtapa2GroupState,
  savePropuestaToSupabase,
  setPropuestaGanadoraToSupabase,
} from '../lib/supabaseService';
import type {
  AlumnoRecord,
  EtapaRecord,
  GroupTheme,
  PropuestaRecord,
  SessionUser,
  VotoEtapa2Record,
} from '../types';

interface Etapa2WorkspaceProps {
  grupoId?: string | number;
  grupoNumero: number;
  activeCode: string;
  theme: GroupTheme;
  session: SessionUser;
  members: AlumnoRecord[];
  stage1Rows: EtapaRecord[];
  propuestas: PropuestaRecord[];
  votosEtapa2: VotoEtapa2Record[];
  etapa2MissingTables?: string[];
  onDataUpdated: () => Promise<void>;
  onGoToStage: (stageNum: number) => void;
}

function parseViability(raw: string): { choice: 'Sí' | 'No'; reason: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { choice: 'Sí', reason: '' };
  if (/^no\b/i.test(trimmed)) {
    const cleaned = trimmed.replace(/^no\s*[—:-]?\s*/i, '').trim();
    return { choice: 'No', reason: cleaned };
  }
  const cleaned = trimmed.replace(/^s[ií]\s*[—:-]?\s*/i, '').trim();
  return { choice: 'Sí', reason: cleaned };
}

export function formatCOP(rawCost: string): string {
  const digits = (rawCost || '').replace(/[^\d]/g, '');
  if (!digits) return rawCost || 'Por definir';
  const num = Number(digits);
  if (!Number.isFinite(num)) return rawCost;
  return `$${num.toLocaleString('es-CO')} COP`;
}

export function Etapa2Workspace({
  grupoId,
  grupoNumero,
  activeCode,
  theme,
  session,
  members,
  stage1Rows,
  propuestas,
  votosEtapa2,
  etapa2MissingTables = [],
  onDataUpdated,
  onGoToStage,
}: Etapa2WorkspaceProps) {
  const groupPropuestas = propuestas.filter((p) =>
    matchesGroupScope(p, activeCode, grupoNumero)
  );
  const groupVotos = votosEtapa2.filter((v) =>
    matchesGroupScope(v, activeCode, grupoNumero)
  );

  const {
    voteCounts,
    studentVotes,
    winner,
    isTie,
    tiedProposals,
    needsConsensus,
    consensusCandidate,
  } = resolveEtapa2GroupState(groupPropuestas, groupVotos);

  const myStage1 = stage1Rows.find(
    (e) =>
      (e.alumno_nombre || e.creado_por || e.ultimo_editor || '')
        .trim()
        .toLowerCase() === session.nombre.trim().toLowerCase()
  );
  const hasFinishedStage1 = Boolean(myStage1?.completada);

  const myProposal = groupPropuestas.find(
    (p) =>
      p.nombre_alumno.trim().toLowerCase() === session.nombre.trim().toLowerCase()
  );
  const myVote = studentVotes.find(
    (v) => v.quien_vota.trim().toLowerCase() === session.nombre.trim().toLowerCase()
  );

  // Form state for Etapa 2A
  const [editingProposal, setEditingProposal] = useState(false);
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [materiales, setMateriales] = useState('');
  const [costo, setCosto] = useState('');
  const [viabTecChoice, setViabTecChoice] = useState<'Sí' | 'No'>('Sí');
  const [viabTecWhy, setViabTecWhy] = useState('');
  const [viabEcoChoice, setViabEcoChoice] = useState<'Sí' | 'No'>('Sí');
  const [viabEcoWhy, setViabEcoWhy] = useState('');
  const [fotoUrl, setFotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [savingProposal, setSavingProposal] = useState(false);
  const [proposalMsg, setProposalMsg] = useState('');
  const [proposalErr, setProposalErr] = useState('');

  // Voting UI state for Etapa 2B
  const [votingOpen, setVotingOpen] = useState(false);
  const [votingBusyId, setVotingBusyId] = useState<string | null>(null);
  const [voteMsg, setVoteMsg] = useState('');
  const [voteErr, setVoteErr] = useState('');
  const [resettingVotes, setResettingVotes] = useState(false);
  const [selectingWinnerId, setSelectingWinnerId] = useState<string | null>(null);

  // SQL helper toggle & manual wall refresh
  const [showSql, setShowSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [refreshingWall, setRefreshingWall] = useState(false);

  // Realtime sync across PC & mobile for shared group wall and votes
  useEffect(() => {
    const channel = supabase
      .channel(`etapa2-wall-${activeCode || grupoNumero}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'propuestas' },
        () => {
          void onDataUpdated();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'votos_etapa2' },
        () => {
          void onDataUpdated();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeCode, grupoNumero]);

  useEffect(() => {
    if (myProposal) {
      setTitulo(myProposal.titulo);
      setDescripcion(myProposal.descripcion);
      setMateriales(myProposal.materiales);
      setCosto(myProposal.costo);
      const tec = parseViability(myProposal.viabilidad_tecnica);
      setViabTecChoice(tec.choice);
      setViabTecWhy(tec.reason);
      const eco = parseViability(myProposal.viabilidad_economica);
      setViabEcoChoice(eco.choice);
      setViabEcoWhy(eco.reason);
      setFotoUrl(myProposal.foto_url || '');
      setEditingProposal(false);
    } else {
      setTitulo('');
      setDescripcion('');
      setMateriales('');
      setCosto('');
      setViabTecChoice('Sí');
      setViabTecWhy('');
      setViabEcoChoice('Sí');
      setViabEcoWhy('');
      setFotoUrl('');
    }
    setProposalMsg('');
    setProposalErr('');
  }, [myProposal?.id, activeCode, grupoNumero]);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(ETAPA2_SETUP_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2200);
    } catch {
      // ignore
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProposalErr('');
    setUploadingPhoto(true);
    try {
      const url = await compressAndUploadPhoto(file, grupoNumero, 2);
      setFotoUrl(url);
    } catch (err: unknown) {
      setProposalErr(
        err instanceof Error ? err.message : 'No se pudo procesar la imagen.'
      );
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSubmitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    setProposalErr('');
    setProposalMsg('');

    if (!titulo.trim()) {
      setProposalErr('Escribe un título para tu idea.');
      return;
    }
    if (!descripcion.trim()) {
      setProposalErr('Describe qué van a construir.');
      return;
    }
    if (!materiales.trim()) {
      setProposalErr('Lista los materiales que necesita la propuesta.');
      return;
    }
    if (!costo.trim()) {
      setProposalErr('Indica el costo aproximado en pesos colombianos.');
      return;
    }
    if (!viabTecWhy.trim()) {
      setProposalErr('Explica por qué sí o no se puede construir en el colegio.');
      return;
    }
    if (!viabEcoWhy.trim()) {
      setProposalErr('Explica por qué sí o no alcanza el presupuesto.');
      return;
    }

    setSavingProposal(true);
    try {
      await savePropuestaToSupabase({
        grupoNumero,
        codigoGrupo: activeCode,
        nombreAlumno: session.nombre,
        titulo,
        descripcion,
        materiales,
        costo,
        viabilidadTecnica: `${viabTecChoice} — ${viabTecWhy.trim()}`,
        viabilidadEconomica: `${viabEcoChoice} — ${viabEcoWhy.trim()}`,
        fotoUrl,
      });
      await onDataUpdated();
      setEditingProposal(false);
      setProposalMsg('Tu propuesta quedó guardada en el muro del grupo.');
    } catch (err: unknown) {
      setProposalErr(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la propuesta en Supabase.'
      );
    } finally {
      setSavingProposal(false);
    }
  };

  const handleVote = async (prop: PropuestaRecord) => {
    setVoteErr('');
    setVoteMsg('');
    setVotingBusyId(String(prop.id));
    try {
      await castVotoEtapa2ToSupabase({
        grupoNumero,
        codigoGrupo: activeCode,
        quienVota: session.nombre,
        propuestaId: prop.id,
        propuestaAutor: prop.nombre_alumno,
      });
      await onDataUpdated();
      setVoteMsg(`Voto registrado por "${prop.titulo}".`);
    } catch (err: unknown) {
      setVoteErr(
        err instanceof Error ? err.message : 'No se pudo registrar tu voto.'
      );
    } finally {
      setVotingBusyId(null);
    }
  };

  const handleResetVotes = async () => {
    setResettingVotes(true);
    setVoteErr('');
    setVoteMsg('');
    try {
      await resetVotosGrupoEtapa2({
        grupoNumero,
        codigoGrupo: activeCode,
      });
      await onDataUpdated();
      setVoteMsg('Votación reiniciada. Pueden votar de nuevo.');
    } catch (err: unknown) {
      setVoteErr(
        err instanceof Error ? err.message : 'No se pudo reiniciar la votación.'
      );
    } finally {
      setResettingVotes(false);
    }
  };

  const handleTeacherDeclareWinner = async (prop: PropuestaRecord) => {
    setSelectingWinnerId(String(prop.id));
    setVoteErr('');
    setVoteMsg('');
    try {
      await setPropuestaGanadoraToSupabase({
        grupoId,
        grupoNumero,
        codigoGrupo: activeCode,
        propuestaId: prop.id,
        propuestaTitulo: prop.titulo,
      });
      await onDataUpdated();
      setVoteMsg(`"${prop.titulo}" fue marcada como propuesta ganadora activa.`);
    } catch (err: unknown) {
      setVoteErr(
        err instanceof Error ? err.message : 'No se pudo marcar la propuesta ganadora.'
      );
    } finally {
      setSelectingWinnerId(null);
    }
  };

  const findStudentProblem = (studentName: string) =>
    stage1Rows.find(
      (e) =>
        (e.alumno_nombre || e.creado_por || e.ultimo_editor || '')
          .trim()
          .toLowerCase() === studentName.trim().toLowerCase()
    )?.contenido || '';

  return (
    <div className="space-y-6">
      {/* Missing Etapa 2 tables banner (non-blocking for rest of app) */}
      {etapa2MissingTables.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-slate-900 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Falta crear las tablas de Etapa 2 en Supabase ({etapa2MissingTables.join(', ')})
                </h3>
                <p className="mt-0.5 text-xs text-slate-700 leading-relaxed">
                  Tu Etapa 1 y tus alumnos siguen intactos. Ejecuta este script SQL en Supabase para guardar propuestas y votos de Etapa 2.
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
                {showSql ? 'Ocultar SQL' : 'Ver SQL Etapa 2'}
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
                {ETAPA2_SETUP_SQL}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Large Winning Proposal Banner when decided */}
      {winner && (
        <div
          style={{ borderColor: theme.hex, backgroundColor: theme.softBg }}
          className="rounded-2xl border-2 p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div
                style={{ backgroundColor: theme.hex }}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white"
              >
                <Award className="h-6 w-6" />
              </div>
              <div>
                <div
                  style={{ color: theme.textAccent }}
                  className="font-mono text-xs font-extrabold uppercase tracking-wider"
                >
                  Propuesta activa del grupo · Etapa 3 desbloqueada
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                  PROPUESTA GANADORA DEL GRUPO
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onGoToStage(3)}
              style={{ backgroundColor: theme.hex }}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-bold text-white shadow-sm hover:opacity-95 whitespace-nowrap"
            >
              <span>Ir a Etapa 3 (Hipótesis)</span>
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-lg font-extrabold text-slate-900">
                {winner.titulo}
              </h4>
              <span className="text-xs font-semibold text-slate-600 tabular-nums">
                Autor: {winner.nombre_alumno} · {voteCounts[String(winner.id)] ?? 0} votos ·{' '}
                {formatCOP(winner.costo)}
              </span>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">
              {winner.descripcion}
            </p>
            <div className="text-xs text-slate-600 pt-1">
              <strong className="text-slate-800">Materiales:</strong> {winner.materiales}
            </div>
          </div>
        </div>
      )}

      {/* Tie Banner */}
      {isTie && !winner && (
        <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-5 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-lg font-extrabold text-amber-950">
                Hay empate, voten de nuevo o el profesor decide
              </h3>
              <p className="mt-1 text-sm text-amber-900">
                Empatadas con {voteCounts[String(tiedProposals[0]?.id)] ?? 0} votos:{' '}
                <strong>{tiedProposals.map((p) => p.titulo).join(' vs ')}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleResetVotes()}
              disabled={resettingVotes}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw
                className={`h-4 w-4 ${resettingVotes ? 'animate-spin' : ''}`}
              />
              <span>{resettingVotes ? 'Reiniciando...' : 'Votar de nuevo'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Consensus Banner when all group voters voted for the same proposal */}
      {needsConsensus && consensusCandidate && !winner && (
        <div className="rounded-2xl border-2 border-sky-400 bg-sky-50 p-5 space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="font-display text-lg font-extrabold text-sky-950">
                Todos votaron por la misma propuesta — se requiere consenso del grupo
              </h3>
              <p className="mt-1 text-sm text-sky-900">
                Cuando todos votan igual, ninguna propuesta gana automáticamente (
                <strong>{consensusCandidate.titulo}</strong>). Conversen para llegar a un
                consenso en el grupo o voten de nuevo.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleTeacherDeclareWinner(consensusCandidate)}
                disabled={selectingWinnerId === String(consensusCandidate.id)}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-2 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-60 whitespace-nowrap"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {selectingWinnerId === String(consensusCandidate.id)
                    ? 'Confirmando...'
                    : 'Confirmar consenso del grupo'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleResetVotes()}
                disabled={resettingVotes}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-4 w-4 ${resettingVotes ? 'animate-spin' : ''}`}
                />
                <span>{resettingVotes ? 'Reiniciando...' : 'Votar de nuevo'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ETAPA 2A: SUBIR PROPUESTA INDIVIDUAL */}
      {session.role === 'student' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <span
                style={{ color: theme.textAccent }}
                className="font-mono text-xs font-bold uppercase tracking-wide"
              >
                Etapa 2A · Propuesta individual
              </span>
              <h3 className="font-display text-lg font-extrabold text-slate-900">
                Tu propuesta de solución STEAM
              </h3>
            </div>
            <span className="text-xs font-medium text-slate-500">
              {session.nombre}
            </span>
          </div>

          {!hasFinishedStage1 && !myProposal ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900">
                    Primero termina tu Etapa 1 (Problema)
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {myStage1?.contenido
                      ? 'Ya escribiste tu problema en Etapa 1; solo falta marcar la etapa como completada y guardarla en Supabase.'
                      : 'Cada estudiante que ya terminó la Etapa 1 puede subir su propuesta individual basada en el problema que eligió.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onGoToStage(1)}
                style={{ backgroundColor: theme.hex }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold text-white"
              >
                Ir a Etapa 1 (Problema)
              </button>
            </div>
          ) : myProposal && !editingProposal ? (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
                  <div>
                    <p className="font-display text-sm font-extrabold text-emerald-950">
                      Ya subiste tu propuesta
                    </p>
                    <p className="text-xs text-emerald-800">
                      Cada alumno puede subir 1 propuesta. Puedes verla o editarla cuando quieras.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingProposal(true)}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100/40 whitespace-nowrap"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Editar mi propuesta</span>
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-base font-extrabold text-slate-900">
                    {myProposal.titulo}
                  </h4>
                  <span className="font-mono text-xs font-bold text-slate-700 tabular-nums">
                    {formatCOP(myProposal.costo)}
                  </span>
                </div>
                {myStage1?.contenido && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700">
                    <span className="font-bold text-slate-900">
                      Problema que resuelve (Etapa 1):{' '}
                    </span>
                    {myStage1.contenido}
                  </div>
                )}
                <p className="text-sm text-slate-700 whitespace-pre-wrap">
                  <strong className="text-slate-900">¿Qué vamos a construir?: </strong>
                  {myProposal.descripcion}
                </p>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">
                  <strong className="text-slate-900">Materiales: </strong>
                  {myProposal.materiales}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-slate-700">
                    <strong className="block text-slate-900">
                      Viabilidad técnica (colegio):
                    </strong>
                    {myProposal.viabilidad_tecnica}
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-slate-700">
                    <strong className="block text-slate-900">
                      Viabilidad económica:
                    </strong>
                    {myProposal.viabilidad_economica}
                  </div>
                </div>
                {myProposal.foto_url && (
                  <img
                    src={myProposal.foto_url}
                    alt={`Dibujo o foto de ${myProposal.titulo}`}
                    referrerPolicy="no-referrer"
                    className="max-h-56 w-full rounded-xl border border-slate-200 object-contain bg-white"
                  />
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitProposal} className="space-y-4">
              {/* Show Etapa 1 problem */}
              <div
                style={{ backgroundColor: theme.softBg, borderColor: theme.softBorder }}
                className="rounded-xl border p-3.5 space-y-1"
              >
                <span className="text-xs font-bold text-slate-800">
                  ¿Qué problema resuelve? (tu problema de Etapa 1)
                </span>
                <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {myStage1?.contenido || 'Sin texto guardado en Etapa 1.'}
                </p>
              </div>

              <div>
                <label
                  htmlFor="prop-titulo"
                  className="mb-1.5 block text-sm font-bold text-slate-900"
                >
                  Título de la idea
                </label>
                <input
                  id="prop-titulo"
                  type="text"
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ej: Sensor de humedad solar para la huerta escolar"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="prop-desc"
                  className="mb-1.5 block text-sm font-bold text-slate-900"
                >
                  ¿Qué vamos a construir?
                </label>
                <textarea
                  id="prop-desc"
                  rows={3}
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Explica cómo funciona tu solución y qué construiría el equipo..."
                  className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="prop-materiales"
                    className="mb-1.5 block text-sm font-bold text-slate-900"
                  >
                    Materiales que necesita
                  </label>
                  <textarea
                    id="prop-materiales"
                    rows={3}
                    value={materiales}
                    onChange={(e) => setMateriales(e.target.value)}
                    placeholder="Ej: 1 Arduino Uno, 2 botellas recicladas, manguera, cables..."
                    className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prop-costo"
                    className="mb-1.5 block text-sm font-bold text-slate-900"
                  >
                    Costo aproximado (pesos colombianos)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-bold text-slate-500">
                      $
                    </span>
                    <input
                      id="prop-costo"
                      type="text"
                      inputMode="numeric"
                      value={costo}
                      onChange={(e) => setCosto(e.target.value)}
                      placeholder="45000"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-8 pr-14 font-mono text-sm text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none"
                    />
                    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-slate-500">
                      COP
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    Calcula cuánto cuesta en total entre reciclado y comprado.
                  </p>
                </div>
              </div>

              {/* Viabilidad técnica */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">
                    Viabilidad técnica: ¿Se puede construir en el colegio?
                  </span>
                  <div className="flex gap-1.5 rounded-lg bg-slate-200/80 p-1">
                    {(['Sí', 'No'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setViabTecChoice(opt)}
                        style={
                          viabTecChoice === opt
                            ? { backgroundColor: theme.hex, color: '#FFFFFF' }
                            : undefined
                        }
                        className={`min-h-[36px] rounded-md px-3.5 text-xs font-bold transition-colors ${
                          viabTecChoice === opt ? '' : 'text-slate-700'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="text"
                  value={viabTecWhy}
                  onChange={(e) => setViabTecWhy(e.target.value)}
                  placeholder="¿Por qué? (herramientas, tiempo, espacio o conocimientos)"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              {/* Viabilidad económica */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">
                    Viabilidad económica: ¿Alcanza la plata?
                  </span>
                  <div className="flex gap-1.5 rounded-lg bg-slate-200/80 p-1">
                    {(['Sí', 'No'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setViabEcoChoice(opt)}
                        style={
                          viabEcoChoice === opt
                            ? { backgroundColor: theme.hex, color: '#FFFFFF' }
                            : undefined
                        }
                        className={`min-h-[36px] rounded-md px-3.5 text-xs font-bold transition-colors ${
                          viabEcoChoice === opt ? '' : 'text-slate-700'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="text"
                  value={viabEcoWhy}
                  onChange={(e) => setViabEcoWhy(e.target.value)}
                  placeholder="¿Por qué? (aporte del grupo, reciclaje o costo accesible)"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              {/* Optional Photo or Drawing */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">
                    Foto o dibujo (opcional)
                  </span>
                  {fotoUrl && (
                    <button
                      type="button"
                      onClick={() => setFotoUrl('')}
                      className="inline-flex min-h-[34px] items-center gap-1 text-xs font-semibold text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Quitar
                    </button>
                  )}
                </div>
                {fotoUrl ? (
                  <img
                    src={fotoUrl}
                    alt="Boceto de la propuesta"
                    referrerPolicy="no-referrer"
                    className="max-h-56 w-full rounded-xl border border-slate-200 object-contain bg-slate-50"
                  />
                ) : (
                  <label className="flex min-h-[92px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-3 text-center hover:border-slate-400">
                    <div className="flex items-center gap-2 text-slate-600">
                      <Camera className="h-4 w-4" />
                      <ImageIcon className="h-4 w-4" />
                      <span className="text-xs font-semibold text-slate-800">
                        {uploadingPhoto
                          ? 'Subiendo imagen...'
                          : 'Toca para subir foto o dibujo de tu idea'}
                      </span>
                    </div>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handlePhotoChange}
                      disabled={uploadingPhoto}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>

              {proposalErr && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800">
                  {proposalErr}
                </div>
              )}
              {proposalMsg && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                  {proposalMsg}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={savingProposal || uploadingPhoto}
                  style={{ backgroundColor: theme.hex }}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {savingProposal
                      ? 'Guardando propuesta...'
                      : myProposal
                      ? 'Actualizar mi propuesta'
                      : 'Subir mi propuesta al muro'}
                  </span>
                </button>
                {editingProposal && (
                  <button
                    type="button"
                    onClick={() => setEditingProposal(false)}
                    className="min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          )}
        </section>
      )}

      {/* MURO DEL GRUPO */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <span
              style={{ color: theme.textAccent }}
              className="font-mono text-xs font-bold uppercase tracking-wide"
            >
              Muro general del grupo {activeCode ? `· ${activeCode}` : `· Equipo ${grupoNumero}`}
            </span>
            <h3 className="font-display text-lg font-extrabold text-slate-900">
              Propuestas individuales del equipo
            </h3>
            <p className="text-xs text-slate-500">
              Muro compartido en vivo para los {MAX_STUDENTS_PER_GROUP} integrantes (igual en PC y celular).
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 tabular-nums">
              <Users className="h-4 w-4 text-slate-400" />
              <span>
                {groupPropuestas.length} de {Math.max(members.length, 4)} propuestas
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                setRefreshingWall(true);
                try {
                  await onDataUpdated();
                } finally {
                  setRefreshingWall(false);
                }
              }}
              disabled={refreshingWall}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingWall ? 'animate-spin' : ''}`} />
              <span>Actualizar muro</span>
            </button>
          </div>
        </div>

        {groupPropuestas.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center text-sm text-slate-600">
            El muro del grupo {activeCode || `Equipo ${grupoNumero}`} está vacío. Lo que publique cualquiera de los {MAX_STUDENTS_PER_GROUP} integrantes aparecerá aquí en PC y celular.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {groupPropuestas.map((prop) => {
              const votes = voteCounts[String(prop.id)] ?? 0;
              const isWinner = winner && String(winner.id) === String(prop.id);
              const isMine =
                prop.nombre_alumno.trim().toLowerCase() ===
                session.nombre.trim().toLowerCase();
              const problemText = findStudentProblem(prop.nombre_alumno);

              return (
                <article
                  key={prop.id}
                  style={
                    isWinner
                      ? { borderColor: theme.hex, backgroundColor: theme.softBg }
                      : undefined
                  }
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                          <span className="font-bold text-slate-900">
                            {prop.nombre_alumno}
                          </span>
                          {isMine && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span style={{ color: theme.textAccent }} className="font-semibold">
                                Tu idea
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-800">
                            {votes} {votes === 1 ? 'voto' : 'votos'}
                          </span>
                        </div>
                        <h4 className="mt-1 font-display text-base font-extrabold text-slate-900">
                          {prop.titulo}
                        </h4>
                      </div>

                      {isWinner && (
                        <span
                          style={{ backgroundColor: theme.hex }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-white"
                        >
                          <Award className="h-3 w-3" />
                          Ganadora
                        </span>
                      )}
                    </div>

                    {problemText && (
                      <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
                        <strong className="text-slate-800">Problema (E1): </strong>
                        {problemText}
                      </p>
                    )}

                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                      {prop.descripcion}
                    </p>

                    <div className="space-y-1 text-xs text-slate-700">
                      <div>
                        <strong className="text-slate-900">Materiales: </strong>
                        {prop.materiales}
                      </div>
                      <div>
                        <strong className="text-slate-900">Costo aproximado: </strong>
                        <span className="font-mono font-bold tabular-nums text-slate-900">
                          {formatCOP(prop.costo)}
                        </span>
                      </div>
                      <div>
                        <strong className="text-slate-900">Viabilidad técnica: </strong>
                        {prop.viabilidad_tecnica}
                      </div>
                      <div>
                        <strong className="text-slate-900">Viabilidad económica: </strong>
                        {prop.viabilidad_economica}
                      </div>
                    </div>

                    {prop.foto_url && (
                      <img
                        src={prop.foto_url}
                        alt={prop.titulo}
                        referrerPolicy="no-referrer"
                        className="max-h-44 w-full rounded-xl border border-slate-200 object-contain bg-white"
                      />
                    )}
                  </div>

                  {session.role === 'teacher' && !isWinner && (
                    <div className="border-t border-slate-200 pt-3">
                      <button
                        type="button"
                        disabled={selectingWinnerId === String(prop.id)}
                        onClick={() => void handleTeacherDeclareWinner(prop)}
                        className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-55"
                      >
                        <Award className="h-3.5 w-3.5" />
                        <span>
                          {selectingWinnerId === String(prop.id)
                            ? 'Guardando ganadora...'
                            : 'Declarar ganadora (Profe decide)'}
                        </span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* ETAPA 2B: SOCIALIZACIÓN Y VOTACIÓN */}
        <div className="border-t border-slate-200 pt-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span
                style={{ color: theme.textAccent }}
                className="font-mono text-xs font-bold uppercase tracking-wide"
              >
                Etapa 2B · Socialización y votación
              </span>
              <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                Votos en vivo: {studentVotes.length} de {MAX_STUDENTS_PER_GROUP} registrados
                {studentVotes.length > 0 &&
                  ` (${studentVotes.map((v) => v.quien_vota).join(', ')})`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setVotingOpen((prev) => !prev)}
              disabled={groupPropuestas.length === 0}
              style={{ backgroundColor: theme.hex }}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-extrabold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
            >
              <Vote className="h-4 w-4" />
              <span>VOTAR POR LA PROPUESTA DEL GRUPO</span>
            </button>
          </div>

          {votingOpen && groupPropuestas.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700">
                  {session.role === 'teacher'
                    ? 'Vista docente: aquí ves la votación en vivo o puedes declarar una ganadora.'
                    : 'Votación abierta: elige UNA propuesta (puedes votar por tu propia idea). Solo puedes votar una vez por propuesta.'}
                </p>
                {myVote && (
                  <span className="text-xs font-bold text-emerald-700">
                    Tu voto actual está registrado
                  </span>
                )}
              </div>

              <div className="space-y-2">
                {groupPropuestas.map((prop) => {
                  const isOwn =
                    prop.nombre_alumno.trim().toLowerCase() ===
                    session.nombre.trim().toLowerCase();
                  const votes = voteCounts[String(prop.id)] ?? 0;
                  const votedForThis =
                    myVote &&
                    (myVote.propuesta_elegida === String(prop.id) ||
                      myVote.propuesta_elegida.toLowerCase() ===
                        prop.titulo.toLowerCase());

                  return (
                    <div
                      key={`vote-${prop.id}`}
                      className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="font-display text-sm font-bold text-slate-900">
                          {prop.titulo}
                        </div>
                        <div className="text-xs text-slate-600 tabular-nums">
                          Por {prop.nombre_alumno}
                          {isOwn ? ' (tuya)' : ''} ·{' '}
                          <strong>
                            {votes} {votes === 1 ? 'voto' : 'votos'}
                          </strong>
                        </div>
                      </div>

                      {session.role === 'student' ? (
                        <button
                          type="button"
                          disabled={Boolean(votedForThis) || votingBusyId === String(prop.id)}
                          onClick={() => void handleVote(prop)}
                          style={
                            votedForThis
                              ? { backgroundColor: theme.hex, color: '#FFFFFF' }
                              : undefined
                          }
                          className={`min-h-[42px] shrink-0 rounded-xl px-4 text-xs font-bold transition-colors ${
                            votedForThis
                              ? 'cursor-default'
                              : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                          }`}
                        >
                          {votedForThis
                            ? 'Ya votaste por esta'
                            : votingBusyId === String(prop.id)
                            ? 'Votando...'
                            : isOwn
                            ? 'Votar por tu propuesta'
                            : 'Votar por esta'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={selectingWinnerId === String(prop.id)}
                          onClick={() => void handleTeacherDeclareWinner(prop)}
                          className="min-h-[42px] shrink-0 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-55"
                        >
                          Elegir ganadora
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
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
