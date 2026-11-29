import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  HelpCircle,
  MessageCircle,
  RefreshCw,
  Send,
} from 'lucide-react';
import type { ChatMensaje, GroupTheme, StageDefinition } from '../types';

interface SocraticChatPanelProps {
  stage: StageDefinition;
  theme: GroupTheme;
  grupoNombre: string;
  codigoGrupo?: string;
  alumnoNombre: string;
  borradorTexto: string;
  messages: ChatMensaje[];
  onMessagesSaved: (updatedMessages: ChatMensaje[]) => Promise<void>;
  onApplyFormulatedProblem?: (formulatedText: string) => void;
}

function extractFormulatedProblem(text: string): string | null {
  const match = text.match(/\[PROBLEMA FORMULADO\]([\s\S]*?)\[\/PROBLEMA FORMULADO\]/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return null;
}

function cleanDisplayMessage(text: string): string {
  return text
    .replace(/\[PROBLEMA FORMULADO\]/gi, '')
    .replace(/\[\/PROBLEMA FORMULADO\]/gi, '')
    .trim();
}

export function SocraticChatPanel({
  stage,
  theme,
  grupoNombre,
  codigoGrupo,
  alumnoNombre,
  borradorTexto,
  messages,
  onMessagesSaved,
  onApplyFormulatedProblem,
}: SocraticChatPanelProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isBusy503, setIsBusy503] = useState(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<{
    message: string;
    historySnapshot: ChatMensaje[];
  } | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, stage.numero, isBusy503]);

  const callMentorApi = async (
    cleanMessage: string,
    historyToSend: ChatMensaje[],
    historyWithStudent: ChatMensaje[]
  ) => {
    setErrorMsg('');
    setIsBusy503(false);
    setSending(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 25000);

    try {
      const res = await fetch('/api/mentor-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: cleanMessage,
          history: historyToSend,
          etapaNumero: stage.numero,
          etapaTitulo: stage.titulo,
          etapaDescripcion: stage.explicacionCorta,
          grupoNumero: theme.numero,
          grupoNombre,
          codigoGrupo,
          alumnoNombre,
          borradorTexto,
        }),
      });

      let data: { reply?: string; error?: string; code?: string; detail?: string } = {};
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        try {
          data = await res.json();
        } catch (jsonErr) {
          console.error('[Mentor] Error al leer respuesta JSON de /api/mentor-chat:', jsonErr);
          data = {};
        }
      } else {
        const rawText = await res.text().catch(() => '');
        console.error(
          `[Mentor] Respuesta no JSON (${res.status}) desde /api/mentor-chat:`,
          rawText.slice(0, 300)
        );
      }

      if (data.code === 'MISSING_API_KEY') {
        console.error('[Mentor] Falta GEMINI_API_KEY:', data.detail || data.error);
        setIsBusy503(false);
        setErrorMsg(
          data.error ||
            'El mentor aún no tiene configurada la clave GEMINI_API_KEY en Settings > Secrets.'
        );
        setLastFailedPrompt({
          message: cleanMessage,
          historySnapshot: historyToSend,
        });
        return;
      }

      if (data.code === 'INVALID_API_KEY') {
        console.error('[Mentor] Llave Gemini inválida:', data.detail || data.error);
        setIsBusy503(false);
        setErrorMsg(
          data.error ||
            'La llave GEMINI_API_KEY no es válida. Revísala en Settings > Secrets.'
        );
        setLastFailedPrompt({
          message: cleanMessage,
          historySnapshot: historyToSend,
        });
        return;
      }

      if (res.status === 503 || res.status === 429 || data.code === 'MENTOR_BUSY') {
        console.error('[Mentor] Gemini ocupado/cuota:', res.status, data.detail || data.error);
        setIsBusy503(true);
        setErrorMsg(data.error || 'El mentor está ocupado, intenta en 1 minuto');
        setLastFailedPrompt({
          message: cleanMessage,
          historySnapshot: historyToSend,
        });
        return;
      }

      if (!res.ok || !data.reply) {
        console.error('[Mentor] Error de respuesta:', res.status, data.detail || data.error || data);
        const friendlyError =
          data.error && !data.error.trim().startsWith('{')
            ? data.error
            : 'No pudimos recibir respuesta del mentor. Intenta nuevamente.';
        setErrorMsg(friendlyError);
        setLastFailedPrompt({
          message: cleanMessage,
          historySnapshot: historyToSend,
        });
        return;
      }

      setLastFailedPrompt(null);
      const mentorMsg: ChatMensaje = {
        id: `mn-${Date.now()}`,
        rol: 'mentor',
        mensaje: data.reply,
        alumno_nombre: 'Tutor Mentor STEAM',
        created_at: new Date().toISOString(),
      };

      await onMessagesSaved([...historyWithStudent, mentorMsg]);
    } catch (err: unknown) {
      console.error('[Mentor] Error de conexión/red con Gemini:', err);
      if (err instanceof DOMException && err.name === 'AbortError') {
        setIsBusy503(false);
        setErrorMsg('El mentor tardó demasiado en responder. Intenta de nuevo.');
      } else {
        setIsBusy503(true);
        setErrorMsg('El mentor está ocupado, intenta en 1 minuto');
      }
      setLastFailedPrompt({
        message: cleanMessage,
        historySnapshot: historyToSend,
      });
    } finally {
      window.clearTimeout(timeoutId);
      setSending(false);
    }
  };

  const sendPrompt = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || sending) return;

    setInput('');
    const studentMsg: ChatMensaje = {
      id: `st-${Date.now()}`,
      rol: 'student',
      mensaje: clean,
      alumno_nombre: alumnoNombre,
      created_at: new Date().toISOString(),
    };

    const updatedHistory = [...messages, studentMsg];
    try {
      await onMessagesSaved(updatedHistory);
    } catch {
      // Proceed to call mentor even if Supabase write had a transient issue
    }

    await callMentorApi(clean, messages, updatedHistory);
  };

  const handleRetryLast = async () => {
    if (!lastFailedPrompt || sending) return;
    await callMentorApi(
      lastFailedPrompt.message,
      lastFailedPrompt.historySnapshot,
      messages
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(input);
  };

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden">
      {/* Header */}
      <div
        style={{ backgroundColor: theme.softBg, borderColor: theme.softBorder }}
        className="border-b px-4 py-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              style={{ backgroundColor: theme.hex }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white shrink-0"
            >
              <MessageCircle className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Tutor Mentor · Etapa {stage.numero}
              </h3>
              <p className="text-xs text-slate-600">
                {stage.numero === 1
                  ? 'Asesoría ABP y Design Thinking para formular tu problema'
                  : 'Preguntas guía de indagación, sin hacer tu tarea'}
              </p>
            </div>
          </div>
          <span className="text-xs font-medium tabular-nums text-slate-500">
            {messages.length} msgs
          </span>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 min-h-[260px] max-h-[430px] overflow-y-auto p-4 space-y-3 bg-slate-50/50">
        {messages.length === 0 ? (
          <div className="space-y-3 py-2">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-sm text-slate-700 leading-relaxed">
              {stage.numero === 1 ? (
                <>
                  ¡Hola <strong>{alumnoNombre}</strong>! Vamos a elegir y definir tu problema usando ABP y Design Thinking. Cuéntame qué viste en tu entorno o toca una guía para empezar:
                </>
              ) : (
                <>
                  Cuéntame qué idea tiene tu equipo para <strong>{stage.nombreCompleto}</strong> o toca una pregunta para empezar a reflexionar:
                </>
              )}
            </div>
            <div className="space-y-2">
              {stage.preguntasGuia.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendPrompt(q)}
                  className="flex w-full min-h-[44px] items-start gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition-colors"
                >
                  <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: theme.hex }} />
                  <span>{q}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isMentor = msg.rol === 'mentor';
            const formulatedBlock = isMentor
              ? extractFormulatedProblem(msg.mensaje)
              : null;
            const cleanText = cleanDisplayMessage(msg.mensaje);

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMentor ? 'items-start' : 'items-end'}`}
              >
                <div className="mb-1 flex items-center gap-1.5 text-[11px] text-slate-500 px-1">
                  <span className="font-semibold">
                    {isMentor ? 'Tutor Mentor STEAM' : msg.alumno_nombre}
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
                    !isMentor
                      ? { backgroundColor: theme.hex, color: '#FFFFFF' }
                      : undefined
                  }
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    isMentor
                      ? 'border border-slate-200 bg-white text-slate-800'
                      : 'text-white'
                  }`}
                >
                  {cleanText}

                  {formulatedBlock && stage.numero === 1 && onApplyFormulatedProblem && (
                    <div className="mt-3 border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        onClick={() => onApplyFormulatedProblem(formulatedBlock)}
                        style={{ backgroundColor: theme.softBg, color: theme.textAccent }}
                        className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold hover:opacity-90 transition-opacity"
                      >
                        <ArrowDownToLine className="h-4 w-4" />
                        <span>Pasar este problema a mi Etapa 1</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex items-start">
            <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-500">
              Formulando pregunta guía...
            </div>
          </div>
        )}
        <div ref={listEndRef} />
      </div>

      {/* Friendly 503 / Retry Banner */}
      {errorMsg && (
        <div
          className={`border-t px-4 py-3 ${
            isBusy503
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 text-xs sm:text-sm font-semibold">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            {lastFailedPrompt && (
              <button
                type="button"
                onClick={handleRetryLast}
                disabled={sending}
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${sending ? 'animate-spin' : ''}`} />
                <span>Reintentar</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Input */}
      <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-white p-3">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              stage.numero === 1
                ? 'Cuenta qué viste, a quién afecta o la causa...'
                : 'Cuéntale tu idea o duda al mentor...'
            }
            disabled={sending}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            style={{ backgroundColor: theme.hex }}
            aria-label="Enviar mensaje al mentor"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl px-3.5 text-white hover:opacity-95 disabled:opacity-45 transition-opacity"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
