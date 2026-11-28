import { GoogleGenAI, ThinkingLevel } from '@google/genai';

interface ApiRequest {
  method?: string;
  body?: unknown;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (data: unknown) => void;
  end: (data?: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

function getApiKeys(): { groqKey: string; geminiKey: string } {
  const rawGroq = process.env.GROQ_API_KEY;
  const groqKey = typeof rawGroq === 'string' ? rawGroq.trim() : '';

  const rawGemini = process.env.GEMINI_API_KEY;
  const geminiTrimmed = typeof rawGemini === 'string' ? rawGemini.trim() : '';
  const geminiKey = geminiTrimmed && geminiTrimmed !== 'MY_GEMINI_API_KEY' ? geminiTrimmed : '';

  return { groqKey, geminiKey };
}

function getGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isModelOverloadedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { status?: number; code?: number | string; message?: string };
  if (anyErr.status === 503 || anyErr.code === 503) return true;
  const msg = String(anyErr.message ?? err).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('overloaded') ||
    msg.includes('high demand') ||
    msg.includes('capacity') ||
    msg.includes('temporarily unavailable')
  );
}

function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { status?: number; code?: number | string; message?: string };
  if (anyErr.status === 429 || anyErr.code === 429) return true;
  const msg = String(anyErr.message ?? err).toLowerCase();
  return msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('quota');
}

function isInvalidApiKeyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { status?: number; code?: number | string; message?: string };
  const msg = String(anyErr.message ?? err).toLowerCase();
  return (
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('invalid api key') ||
    msg.includes('invalid_api_key') ||
    anyErr.status === 401 ||
    (anyErr.status === 403 && msg.includes('permission_denied'))
  );
}

function parseBody(rawBody: unknown): Record<string, unknown> {
  if (!rawBody) return {};
  if (typeof rawBody === 'string') {
    try {
      const parsed = JSON.parse(rawBody);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : {};
}

async function callGroqMentor(params: {
  groqKey: string;
  systemInstruction: string;
  history: Array<{ rol: 'student' | 'mentor'; mensaje: string }>;
  cleanMessage: string;
}): Promise<{ status: number; reply?: string; code?: string; error?: string }> {
  const groqMessages = [
    { role: 'system', content: params.systemInstruction },
    ...params.history.map((item) => ({
      role: item.rol === 'mentor' ? 'assistant' : 'user',
      content: String(item.mensaje).slice(0, 1200),
    })),
    { role: 'user', content: params.cleanMessage },
  ];

  const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.groqKey}`,
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: groqMessages,
      temperature: 0.6,
      max_tokens: 320,
    }),
  });

  if (groqRes.status === 401 || groqRes.status === 403) {
    return {
      status: 401,
      code: 'INVALID_API_KEY',
      error: 'La llave GROQ_API_KEY no es válida. Revísala en Vercel > Settings > Environment Variables.',
    };
  }

  if (groqRes.status === 429 || groqRes.status === 503) {
    return {
      status: 503,
      code: 'MENTOR_BUSY',
      error: 'El mentor está ocupado, intenta en 1 minuto',
    };
  }

  if (!groqRes.ok) {
    return {
      status: 500,
      error: 'No pudimos conectar con el mentor en este momento. Intenta nuevamente.',
    };
  }

  const groqJson = (await groqRes.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const reply = groqJson?.choices?.[0]?.message?.content?.trim();

  if (!reply) {
    return {
      status: 503,
      code: 'MENTOR_BUSY',
      error: 'El mentor está ocupado, intenta en 1 minuto',
    };
  }

  return { status: 200, reply };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido. Usa POST.' });
    return;
  }

  try {
    const { groqKey, geminiKey } = getApiKeys();
    if (!groqKey && !geminiKey) {
      res.status(500).json({
        code: 'MISSING_API_KEY',
        error: 'Falta la llave',
      });
      return;
    }

    const body = parseBody(req.body);
    const {
      message,
      history,
      etapaNumero,
      etapaTitulo,
      etapaDescripcion,
      grupoNumero,
      grupoNombre,
      codigoGrupo,
      alumnoNombre,
      borradorTexto,
    } = body;

    const cleanMessage = typeof message === 'string' ? message.trim() : '';
    if (!cleanMessage || cleanMessage.length > 2000) {
      res.status(400).json({ error: 'Escribe una pregunta o idea válida (máximo 2000 caracteres).' });
      return;
    }

    const rawHistory = Array.isArray(history)
      ? history
          .slice(-14)
          .filter(
            (item): item is { rol: 'student' | 'mentor'; mensaje: string } =>
              Boolean(item) &&
              typeof item === 'object' &&
              typeof (item as { mensaje?: unknown }).mensaje === 'string' &&
              ((item as { rol?: unknown }).rol === 'student' ||
                (item as { rol?: unknown }).rol === 'mentor')
          )
      : [];

    const draftSnippet =
      typeof borradorTexto === 'string' && borradorTexto.trim()
        ? borradorTexto.trim().slice(0, 900)
        : 'Todavía no han escrito texto en esta etapa.';

    const isStageOne = Number(etapaNumero) === 1;

    const systemInstruction = isStageOne
      ? [
          'Eres el Tutor Mentor de Asesoría de STEAMANOIDE para estudiantes de secundaria (12 a 16 años).',
          'Tu especialidad es guiar la elección y formulación del problema usando metodologías activas: Aprendizaje Basado en Proyectos (ABP), Design Thinking (Empatizar y Definir) y Aprendizaje por Indagación.',
          '',
          'REGLAS OBLIGATORIAS:',
          '1. NUNCA des la respuesta directa ni inventes el problema o proyecto por el estudiante.',
          '2. Si el estudiante pide que le hagas la tarea o le des ideas ya hechas, niégate con amabilidad y energía positiva y lánzale una pregunta de observación sobre su escuela o comunidad.',
          '3. Haz preguntas guiadas cortas (1 o 2 por turno), avanzando por estas 4 dimensiones si aún faltan:',
          '   - ¿Qué vieron u observaron en su colegio, barrio o entorno?',
          '   - ¿A quién afecta directamente ese problema y cómo lo saben?',
          '   - ¿Cuál creen que es la causa raíz?',
          '   - ¿Qué podrían probar, medir o construir con ciencia, tecnología, ingeniería, arte o matemáticas (STEAM)?',
          '4. Respuestas claras, juveniles y breves (máximo 90 palabras mientras estén explorando).',
          '5. SOLO cuando el estudiante ya haya respondido con sus propias palabras los 4 elementos (qué pasa/problema + a quién afecta + causa + qué podrían probar con STEAM), redacta la síntesis usando exclusivamente sus ideas en este formato exacto para que lo guarde en Etapa 1:',
          '[PROBLEMA FORMULADO]',
          'Problema: ...',
          'Afectados: ...',
          'Causa: ...',
          'Posible solución STEAM: ...',
          '[/PROBLEMA FORMULADO]',
          'Y dile brevemente que ya puede pasarlo y guardarlo en su Etapa 1.',
          '',
          'Contexto:',
          `- Estudiante: ${typeof alumnoNombre === 'string' && alumnoNombre ? alumnoNombre : 'Estudiante'}`,
          `- Grupo: ${typeof grupoNombre === 'string' ? grupoNombre : `Grupo ${grupoNumero ?? '?'}`} ${typeof codigoGrupo === 'string' && codigoGrupo ? `(${codigoGrupo})` : ''}`,
          '- Etapa actual: Etapa 1 — Problema',
          `- Borrador actual del estudiante: "${draftSnippet}"`,
        ].join('\n')
      : [
          'Eres el Tutor Mentor de Asesoría de STEAMANOIDE para estudiantes de secundaria (12 a 16 años), aplicando ABP, Design Thinking y Aprendizaje por Indagación.',
          '',
          'REGLAS ESTRICTAS:',
          '1. NUNCA hagas la tarea por el estudiante ni des soluciones completas listas para copiar.',
          '2. Haz 1 o 2 preguntas guía concretas relacionadas con la etapa actual (¿qué observaron?, ¿cuál es la causa?, ¿qué evidencia tienen?, ¿qué podrían probar o ajustar?).',
          '3. Mantén respuestas breves (máximo 85 palabras), claras y fáciles de leer en celular.',
          '',
          'Contexto:',
          `- Estudiante: ${typeof alumnoNombre === 'string' && alumnoNombre ? alumnoNombre : 'Estudiante'}`,
          `- Grupo: ${typeof grupoNombre === 'string' ? grupoNombre : `Grupo ${grupoNumero ?? '?'}`} ${typeof codigoGrupo === 'string' && codigoGrupo ? `(${codigoGrupo})` : ''}`,
          `- Etapa actual: Etapa ${etapaNumero ?? '?'} — ${typeof etapaTitulo === 'string' ? etapaTitulo : ''}`,
          `- Objetivo de la etapa: ${typeof etapaDescripcion === 'string' ? etapaDescripcion : ''}`,
          `- Borrador actual del grupo: "${draftSnippet}"`,
        ].join('\n');

    if (groqKey) {
      const groqResult = await callGroqMentor({
        groqKey,
        systemInstruction,
        history: rawHistory,
        cleanMessage,
      });

      if (groqResult.reply) {
        res.status(200).json({ reply: groqResult.reply });
        return;
      }

      res.status(groqResult.status).json({
        ...(groqResult.code ? { code: groqResult.code } : {}),
        error: groqResult.error || 'No pudimos conectar con el mentor en este momento.',
      });
      return;
    }

    const ai = getGeminiClient(geminiKey);
    const contents = [
      ...rawHistory.map((item) => ({
        role: item.rol === 'mentor' ? 'model' : 'user',
        parts: [{ text: String(item.mensaje).slice(0, 1200) }],
      })),
      {
        role: 'user',
        parts: [{ text: cleanMessage }],
      },
    ];

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
      },
    });

    const reply = response.text?.trim();
    if (!reply) {
      res.status(503).json({
        error: 'El mentor está ocupado, intenta en 1 minuto',
        code: 'MENTOR_BUSY',
      });
      return;
    }

    res.status(200).json({ reply });
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : 'Error al consultar el mentor.';
    console.error('Mentor chat error:', rawMsg);

    if (isInvalidApiKeyError(err)) {
      res.status(401).json({
        code: 'INVALID_API_KEY',
        error: 'La llave de API configurada no es válida. Revísala en Vercel > Settings > Environment Variables.',
      });
      return;
    }

    if (isModelOverloadedError(err) || isRateLimitError(err)) {
      res.status(503).json({
        error: 'El mentor está ocupado, intenta en 1 minuto',
        code: 'MENTOR_BUSY',
      });
      return;
    }

    res.status(500).json({
      error: 'No pudimos conectar con el mentor en este momento. Intenta nuevamente.',
    });
  }
}
