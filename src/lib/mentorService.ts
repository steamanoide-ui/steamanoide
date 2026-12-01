import type { ChatMensaje } from '../types';

function normalizeKey(raw: unknown): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (
    !trimmed ||
    trimmed === 'MY_GEMINI_API_KEY' ||
    trimmed === 'undefined' ||
    trimmed === 'null'
  ) {
    return '';
  }
  return trimmed;
}

export function getClientGeminiApiKey(): string {
  const viteKey = normalizeKey(import.meta.env?.VITE_GEMINI_API_KEY);
  if (viteKey) return viteKey;

  if (typeof process !== 'undefined' && process.env) {
    const procVite = normalizeKey(process.env.VITE_GEMINI_API_KEY);
    if (procVite) return procVite;
    const procGemini = normalizeKey(process.env.GEMINI_API_KEY);
    if (procGemini) return procGemini;
  }

  return '';
}

export function hasClientGeminiApiKey(): boolean {
  return Boolean(getClientGeminiApiKey());
}

export interface MentorChatRequestPayload {
  message: string;
  history?: ChatMensaje[];
  etapaNumero: number;
  etapaTitulo: string;
  etapaDescripcion?: string;
  grupoNumero: number;
  grupoNombre?: string;
  codigoGrupo?: string;
  alumnoNombre: string;
  borradorTexto?: string;
  asesorEtapa3?: {
    rol: string;
    estudiante: string;
    preguntaEtapa2: string;
    problemaEtapa1?: string;
    borradorHipotesis?: string;
  };
  asesorGeneralEtapa5?: {
    mode?: 'chat' | 'probar_modelo';
    resumenEtapas1a4: string;
    borradorEtapa5?: string;
  };
}

export interface MentorChatResponseData {
  ok: boolean;
  status: number;
  reply?: string;
  error?: string;
  code?: string;
  detail?: string;
}

export async function requestMentorChat(
  payload: MentorChatRequestPayload,
  signal?: AbortSignal
): Promise<MentorChatResponseData> {
  const viteGeminiKey = getClientGeminiApiKey();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (viteGeminiKey) {
    headers['x-gemini-api-key'] = viteGeminiKey;
  }

  const res = await fetch('/api/mentor-chat', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      ...payload,
      ...(viteGeminiKey ? { viteGeminiKey } : {}),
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

  return {
    ok: res.ok,
    status: res.status,
    reply: data.reply,
    error: data.error,
    code: data.code,
    detail: data.detail,
  };
}
