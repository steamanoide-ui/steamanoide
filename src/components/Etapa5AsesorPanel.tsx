import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  FlaskConical,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { requestMentorChat } from '../lib/mentorService';
import type {
  ChatMensaje,
  Etapa3StatePayload,
  EtapaRecord,
  GroupTheme,
  PropuestaRecord,
  RolEtapa3Record,
  SessionUser,
} from '../types';

interface Etapa5AsesorPanelProps {
  grupoNumero: number;
  activeCode: string;
  grupoNombre: string;
  theme: GroupTheme;
  session: SessionUser;
  stage1Rows: EtapaRecord[];
  stage2Record?: EtapaRecord;
  stage3Record?: EtapaRecord;
  stage4Record?: EtapaRecord;
  winningProposal: PropuestaRecord | null;
  groupPropuestas: PropuestaRecord[];
  groupRoles3: RolEtapa3Record[];
  borradorEtapa5: string;
}

function parseEtapa3Summary(
  stage3Record?: EtapaRecord,
  rolesRows: RolEtapa3Record[] = []
): string {
  const parts: string[] = [];

  const rawChat = Array.isArray(stage3Record?.chat_historial)
    ? (stage3Record.chat_historial as unknown as Array<Record<string, unknown>>)
    : [];
  const stateItem = rawChat.find((item) => item && item.rol === 'etapa3_state');

  if (stateItem && stateItem.payload && typeof stateItem.payload === 'object') {
    const payload = stateItem.payload as Partial<Etapa3StatePayload>;
    if (payload.ganadoraRol && payload.hipotesisPorRol?.[payload.ganadoraRol]?.hipotesis) {
      parts.push(
        `Hipótesis ganadora (${payload.ganadoraRol}): ${payload.hipotesisPorRol[payload.ganadoraRol]?.hipotesis}`
      );
    } else if (payload.hipotesisPorRol) {
      const entries = Object.values(payload.hipotesisPorRol)
        .filter((h) => h?.hipotesis?.trim())
        .map((h) => `${h?.rol}: ${h?.hipotesis?.trim()}`);
      if (entries.length > 0) {
        parts.push(entries.join(' | '));
      }
    }
  }

  if (parts.length === 0 && stage3Record?.contenido?.trim()) {
    parts.push(stage3Record.contenido.trim());
  }

  if (parts.length === 0 && rolesRows.length > 0) {
    const roleHyps = rolesRows
      .flatMap((r) => [
        r.hipotesis_principal ? `${r.rol_principal}: ${r.hipotesis_principal}` : '',
        r.hipotesis_extra ? `${r.rol_extra}: ${r.hipotesis_extra}` : '',
      ])
      .filter(Boolean);
    if (roleHyps.length > 0) {
      parts.push(roleHyps.join(' | '));
    }
  }

  return parts.join('\n').trim();
}

export function Etapa5AsesorPanel({
  grupoNumero,
  activeCode,
  grupoNombre,
  theme,
  session,
  stage1Rows,
  stage2Record,
  stage3Record,
  stage4Record,
  winningProposal,
  groupPropuestas,
  groupRoles3,
  borradorEtapa5,
}: Etapa5AsesorPanelProps) {
  const storageKey = useMemo(() => {
    const scope = (activeCode || `GRUPO_${grupoNumero}`).toUpperCase();
    return `steamanoide_etapa5_asesor_${scope}`;
  }, [activeCode, grupoNumero]);

  const [messages, setMessages] = useState<ChatMensaje[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = window.localStorage.getItem(storageKey);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? (parsed as ChatMensaje[]) : [];
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [testingModel, setTestingModel] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showContext, setShowContext] = useState(false);
  const [lastFailed, setLastFailed] = useState<{
    message: string;
    mode: 'chat' | 'probar_modelo';
    historySnapshot: ChatMensaje[];
  } | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  // Sync messages when group changes or backup is restored
  useEffect(() => {
    const loadFromStorage = () => {
      if (typeof window === 'undefined') return;
      try {
        const saved = window.localStorage.getItem(storageKey);
        const parsed = saved ? JSON.parse(saved) : [];
        setMessages(Array.isArray(parsed) ? (parsed as ChatMensaje[]) : []);
      } catch {
        setMessages([]);
      }
    };

    loadFromStorage();
    window.addEventListener('steamanoide:backup-restored', loadFromStorage);
    return () => {
      window.removeEventListener('steamanoide:backup-restored', loadFromStorage);
    };
  }, [storageKey]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(messages));
    } catch {
      // ignore storage quota errors
    }
  }, [messages, storageKey]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, sending, testingModel]);

  const contextEtapas1a4 = useMemo(() => {
    const myStage1 = stage1Rows.find(
      (r) =>
        (r.alumno_nombre || r.creado_por || r.ultimo_editor || '')
          .trim()
          .toLowerCase() === session.nombre.trim().toLowerCase()
    );
    const stage1Texts = [
      myStage1?.contenido?.trim()
        ? `Problema de ${session.nombre}: ${myStage1.contenido.trim()}`
        : '',
      ...stage1Rows
        .filter((r) => r !== myStage1 && r.contenido?.trim())
        .map(
          (r) =>
            `${r.alumno_nombre || r.creado_por || 'Integrante'}: ${r.contenido.trim()}`
        ),
    ].filter(Boolean);

    const etapa1Summary = stage1Texts.join(' | ');

    const myProposal = groupPropuestas.find(
      (p) =>
        p.nombre_alumno.trim().toLowerCase() === session.nombre.trim().toLowerCase()
    );
    const etapa2Summary = winningProposal
      ? `Propuesta ganadora: ${winningProposal.titulo}${
          winningProposal.descripcion ? ` — ${winningProposal.descripcion}` : ''
        }${
          winningProposal.materiales
            ? ` | Materiales propuestos: ${winningProposal.materiales}`
            : ''
        }`
      : myProposal
      ? `Propuesta individual: ${myProposal.titulo}${
          myProposal.descripcion ? ` — ${myProposal.descripcion}` : ''
        }`
      : stage2Record?.contenido?.trim() || '';

    const etapa3Summary = parseEtapa3Summary(stage3Record, groupRoles3);
    const etapa4Summary = stage4Record?.contenido?.trim() || '';

    const sections = [
      `Etapa 1 (Problema): ${etapa1Summary || 'Sin registro aún'}`,
      `Etapa 2 (Propuestas): ${etapa2Summary || 'Sin registro aún'}`,
      `Etapa 3 (Hipótesis): ${etapa3Summary || 'Sin registro aún'}`,
      `Etapa 4 (Materiales): ${etapa4Summary || 'Sin registro aún'}`,
    ];

    return {
      etapa1Summary,
      etapa2Summary,
      etapa3Summary,
      etapa4Summary,
      fullSummary: sections.join('\n'),
    };
  }, [
    stage1Rows,
    stage2Record,
    stage3Record,
    stage4Record,
    winningProposal,
    groupPropuestas,
    groupRoles3,
    session.nombre,
  ]);

  const callAsesorGeneral = async (
    cleanMessage: string,
    mode: 'chat' | 'probar_modelo',
    historyToSend: ChatMensaje[],
    historyWithStudent: ChatMensaje[]
  ) => {
    setErrorMsg('');
    if (mode === 'probar_modelo') {
      setTestingModel(true);
    } else {
      setSending(true);
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 30000);

    try {
      const data = await requestMentorChat(
        {
          message: cleanMessage,
          history: historyToSend,
          etapaNumero: 5,
          etapaTitulo: 'Modelo',
          etapaDescripcion:
            'Construcción de prototipo, modelo funcional, receta, experimento o solución del equipo.',
          grupoNumero,
          grupoNombre,
          codigoGrupo: activeCode,
          alumnoNombre: session.nombre,
          borradorTexto: borradorEtapa5,
          asesorGeneralEtapa5: {
            mode,
            resumenEtapas1a4: contextEtapas1a4.fullSummary,
            borradorEtapa5,
          },
        },
        controller.signal
      );

      if (!data.ok || !data.reply) {
        throw new Error(
          data.error ||
            'No pudimos obtener respuesta del Asesor IA General. Intenta nuevamente.'
        );
      }

      setLastFailed(null);
      const replyMsg: ChatMensaje = {
        id: `a5-${Date.now()}`,
        rol: 'mentor',
        mensaje: data.reply,
        alumno_nombre: 'Asesor IA General',
        created_at: new Date().toISOString(),
      };
      setMessages([...historyWithStudent, replyMsg]);
    } catch (err: unknown) {
      const msg =
        err instanceof DOMException && err.name === 'AbortError'
          ? 'El Asesor IA General tardó demasiado en responder. Intenta de nuevo.'
          : err instanceof Error
          ? err.message
          : 'Error al conectar con el Asesor IA General.';
      setErrorMsg(msg);
      setLastFailed({
        message: cleanMessage,
        mode,
        historySnapshot: historyToSend,
      });
    } finally {
      window.clearTimeout(timeoutId);
      setSending(false);
      setTestingModel(false);
    }
  };

  const handleSend = async (text: string, mode: 'chat' | 'probar_modelo' = 'chat') => {
    const clean = text.trim();
    if (!clean || sending || testingModel) return;

    if (mode === 'chat') {
      setInput('');
    }

    const studentMsg: ChatMensaje = {
      id: `u5-${Date.now()}`,
      rol: 'student',
      mensaje: clean,
      alumno_nombre: session.nombre,
      created_at: new Date().toISOString(),
    };

    const nextHistory = [...messages, studentMsg];
    setMessages(nextHistory);
    await callAsesorGeneral(clean, mode, messages, nextHistory);
  };

  const handleProbarModelo = () => {
    const prompt = borradorEtapa5.trim()
      ? 'Prueba mi modelo actual comparándolo con mis Etapas 1 a 4, dime qué pruebas hacer paso a paso y qué puedo mejorar.'
      : 'Quiero probar mi modelo con base en lo que escribí en las Etapas 1 a 4. Indícame qué verificar paso a paso y cómo evaluarlo.';
    void handleSend(prompt, 'probar_modelo');
  };

  const handleRetry = () => {
    if (!lastFailed || sending || testingModel) return;
    void callAsesorGeneral(
      lastFailed.message,
      lastFailed.mode,
      lastFailed.historySnapshot,
      messages
    );
  };

  return (
    <section className="rounded-2xl border-2 border-slate-200 bg-white overflow-hidden">
      {/* Header */}
      <div
        style={{ backgroundColor: theme.softBg, borderColor: theme.softBorder }}
        className="border-b px-4 py-3.5 sm:px-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <div
              style={{ backgroundColor: theme.hex }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
            >
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-base font-extrabold text-slate-900">
                Asesor IA General
              </h3>
              <p className="text-xs text-slate-600 leading-snug">
                Ayuda abierta en cualquier área (recetas, código, maquetas, experimentos o exposición), personalizada con tus Etapas 1 a 4.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleProbarModelo}
              disabled={sending || testingModel}
              style={{ backgroundColor: theme.hex }}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold text-white shadow-sm hover:opacity-95 disabled:opacity-55 whitespace-nowrap"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>{testingModel ? 'Probando modelo...' : 'Probar mi modelo'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowContext((p) => !p)}
              className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {showContext ? 'Ocultar Etapas 1–4' : 'Ver contexto 1–4'}
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setErrorMsg('');
                  setLastFailed(null);
                }}
                title="Limpiar conversación"
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Limpiar</span>
              </button>
            )}
          </div>
        </div>

        {showContext && (
          <div className="mt-3 rounded-xl border border-slate-200 bg-white/90 p-3 text-xs text-slate-700 space-y-1">
            <div className="font-bold text-slate-900">
              Datos leídos de tus Etapas 1 a 4 para personalizar respuestas:
            </div>
            <div>
              <strong>Etapa 1:</strong>{' '}
              {contextEtapas1a4.etapa1Summary || 'Sin contenido guardado aún'}
            </div>
            <div>
              <strong>Etapa 2:</strong>{' '}
              {contextEtapas1a4.etapa2Summary || 'Sin contenido guardado aún'}
            </div>
            <div>
              <strong>Etapa 3:</strong>{' '}
              {contextEtapas1a4.etapa3Summary || 'Sin contenido guardado aún'}
            </div>
            <div>
              <strong>Etapa 4:</strong>{' '}
              {contextEtapas1a4.etapa4Summary || 'Sin contenido guardado aún'}
            </div>
          </div>
        )}
      </div>

      {/* Chat Messages */}
      <div className="min-h-[240px] max-h-[380px] overflow-y-auto p-4 space-y-3 bg-slate-50/60">
        {messages.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700 leading-relaxed space-y-2">
            <p>
              Hola <strong>{session.nombre}</strong>. Soy tu{' '}
              <strong>Asesor IA General</strong> para la Etapa 5 (Modelo).
            </p>
            <p className="text-xs text-slate-600">
              Pídeme lo que necesites según tu área de trabajo: recetas con los ingredientes que elijas, código, pasos para armar una maqueta, guía de experimento o ideas para tu exposición. También puedes pulsar <strong>Probar mi modelo</strong> para revisar tu avance frente a tus Etapas 1 a 4.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isAssistant = msg.rol === 'mentor';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isAssistant ? 'items-start' : 'items-end'}`}
              >
                <div className="mb-1 flex items-center gap-1.5 px-1 text-[11px] text-slate-500">
                  <span className="font-semibold">
                    {isAssistant ? 'Asesor IA General' : msg.alumno_nombre}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {new Date(msg.created_at).toLocaleTimeString('es-ES', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div
                  style={
                    !isAssistant
                      ? { backgroundColor: theme.hex, color: '#FFFFFF' }
                      : undefined
                  }
                  className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    isAssistant
                      ? 'border border-slate-200 bg-white text-slate-800'
                      : 'text-white'
                  }`}
                >
                  {msg.mensaje}
                </div>
              </div>
            );
          })
        )}

        {(sending || testingModel) && (
          <div className="flex items-start">
            <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-500">
              {testingModel
                ? 'Evaluando y probando tu modelo con tus Etapas 1 a 4...'
                : 'Preparando respuesta personalizada...'}
            </div>
          </div>
        )}
        <div ref={listEndRef} />
      </div>

      {/* Error banner */}
      {errorMsg && (
        <div className="border-t border-red-200 bg-red-50 px-4 py-3 text-red-800">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 text-xs font-semibold">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            {lastFailed && (
              <button
                type="button"
                onClick={handleRetry}
                disabled={sending || testingModel}
                className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Reintentar</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Chat input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend(input, 'chat');
        }}
        className="border-t border-slate-200 bg-white p-3"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending || testingModel}
            placeholder="Pregunta lo que necesites para tu modelo en cualquier área..."
            className="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || testingModel || !input.trim()}
            style={{ backgroundColor: theme.hex }}
            aria-label="Enviar consulta al Asesor IA General"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl px-4 text-white hover:opacity-95 disabled:opacity-45"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </section>
  );
}
