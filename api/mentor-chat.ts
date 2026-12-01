import { GoogleGenAI, ThinkingLevel } from '@google/genai';

interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (data: unknown) => void;
  end: (data?: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

function normalizeGeminiKey(raw: unknown): string {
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

function getGeminiApiKey(clientFallback?: unknown): string {
  const procVite = normalizeGeminiKey(process.env.VITE_GEMINI_API_KEY);
  if (procVite) return procVite;

  const procGemini = normalizeGeminiKey(process.env.GEMINI_API_KEY);
  if (procGemini) return procGemini;

  const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> })?.env;
  const metaVite = normalizeGeminiKey(metaEnv?.VITE_GEMINI_API_KEY);
  if (metaVite) return metaVite;

  const headerOrBodyKey = normalizeGeminiKey(clientFallback);
  if (headerOrBodyKey) return headerOrBodyKey;

  return '';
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
    const body = parseBody(req.body);
    const headerKeyRaw = req.headers?.['x-gemini-api-key'];
    const headerKey = Array.isArray(headerKeyRaw) ? headerKeyRaw[0] : headerKeyRaw;
    const geminiKey = getGeminiApiKey(body.viteGeminiKey ?? headerKey);
    if (!geminiKey) {
      const missingError =
        'El mentor inteligente aún no tiene configurada la clave VITE_GEMINI_API_KEY en Settings > Secrets.';
      console.error('[Mentor Gemini]', missingError);
      res.status(500).json({
        code: 'MISSING_API_KEY',
        error: missingError,
      });
      return;
    }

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
      asesorEtapa3,
      asesorGeneralEtapa5,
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

    const isAsesorEtapa3 =
      Boolean(asesorEtapa3) && typeof asesorEtapa3 === 'object';
    const asesorCtx = isAsesorEtapa3
      ? (asesorEtapa3 as {
          rol?: string;
          estudiante?: string;
          preguntaEtapa2?: string;
          problemaEtapa1?: string;
          borradorHipotesis?: string;
        })
      : null;

    const isAsesorGeneralEtapa5 =
      Boolean(asesorGeneralEtapa5) && typeof asesorGeneralEtapa5 === 'object';
    const asesorEtapa5Ctx = isAsesorGeneralEtapa5
      ? (asesorGeneralEtapa5 as {
          mode?: 'chat' | 'probar_modelo';
          resumenEtapas1a4?: string;
          borradorEtapa5?: string;
        })
      : null;

    const isStageOne = Number(etapaNumero) === 1;

    const systemInstruction = isAsesorGeneralEtapa5 && asesorEtapa5Ctx
      ? [
          'Eres el "Asesor IA General" de STEAMANOIDE para la Etapa 5 (Modelo / Prototipo).',
          'Ayudas al estudiante de forma directa, práctica y personalizada en CUALQUIER área del conocimiento y CUALQUIER tipo de modelo (recetas de cocina con los ingredientes que pida, código de programación, construcción de maquetas, pasos de experimentos, diseño digital o ideas para exposición).',
          '',
          'REGLAS DE RESPUESTA:',
          '1. Responde de manera directa y completa a lo que pida el estudiante:',
          '   - Si pide una receta (o pide modificarla con ingredientes específicos), entrégale la receta completa con ingredientes y pasos.',
          '   - Si pide código, entrégale el código claro, funcional y explicado brevemente.',
          '   - Si pide cómo construir una maqueta, pasos de un experimento o ideas para su exposición, dale pasos concretos y accionables.',
          '2. Personaliza tus consejos conectando con lo que el estudiante y su grupo ya escribieron en las Etapas 1 a 4 (cuando esa información exista).',
          asesorEtapa5Ctx.mode === 'probar_modelo'
            ? '3. MODO "PROBAR MI MODELO": Evalúa lo que el estudiante lleva escrito en la Etapa 5 y en este chat frente a sus Etapas 1 a 4. Entrégale: (a) Coherencia con su Problema, Propuesta, Hipótesis y Materiales; (b) 3 pruebas concretas paso a paso para comprobar si su modelo funciona; (c) Posibles fallas y mejoras rápidas antes de pasar a Ensayo.'
            : '3. Mantén un tono cercano, claro, estructurado con viñetas cortas y fácil de leer en celular.',
          '',
          'Contexto del proyecto del estudiante (Etapas 1 a 4):',
          (asesorEtapa5Ctx.resumenEtapas1a4 || '').trim() ||
            'Aún no hay registros guardados en Etapas 1 a 4.',
          '',
          'Borrador actual en Etapa 5 (Modelo):',
          (asesorEtapa5Ctx.borradorEtapa5 || '').trim() ||
            'Todavía no ha redactado texto en Etapa 5.',
        ].join('\n')
      : isAsesorEtapa3 && asesorCtx
      ? [
          'Eres el Asesor de Hipótesis de STEAMANOIDE para estudiantes de secundaria (12 a 16 años).',
          'Tu única tarea es ayudar al estudiante a preparar SU propia hipótesis en formato "Si... entonces... porque..." usando la Pregunta de la Etapa 2 de su grupo.',
          '',
          'REGLAS OBLIGATORIAS:',
          '1. Responde EXCLUSIVAMENTE con exactamente estas 2 partes claras:',
          '   Consejo: (1 consejo concreto y práctico según su rol para construir la hipótesis)',
          '   Ejemplo: (1 ejemplo en formato exacto "Si..., entonces..., porque..." basado directamente en la Pregunta de la Etapa 2 del grupo)',
          '2. Máximo 95 palabras en total. Directo, claro y fácil de leer en celular.',
          '3. No inventes datos falsos ni agregues saludos largos.',
          '',
          'Contexto del estudiante:',
          `- Estudiante: ${asesorCtx.estudiante || (typeof alumnoNombre === 'string' && alumnoNombre ? alumnoNombre : 'Estudiante')}`,
          `- Rol en Etapa 3: ${asesorCtx.rol || 'LÍDER'}`,
          `- Pregunta de la Etapa 2: "${(asesorCtx.preguntaEtapa2 || '').trim() || 'Pendiente por definir'}"`,
          `- Lo observado en Etapa 1: "${(asesorCtx.problemaEtapa1 || '').trim() || 'Sin resumen de Etapa 1'}"`,
          `- Borrador actual de su hipótesis: "${(asesorCtx.borradorHipotesis || '').trim() || 'Vacío'}"`,
        ].join('\n')
      : isStageOne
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
        detail: 'Gemini devolvió una respuesta vacía.',
      });
      return;
    }

    res.status(200).json({ reply });
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.error('[Mentor Gemini Error]:', rawMsg);

    if (isInvalidApiKeyError(err)) {
      res.status(401).json({
        code: 'INVALID_API_KEY',
        error: 'La llave VITE_GEMINI_API_KEY / GEMINI_API_KEY no es válida. Revísala en Settings > Secrets.',
        detail: rawMsg,
      });
      return;
    }

    if (isModelOverloadedError(err) || isRateLimitError(err)) {
      res.status(503).json({
        error: 'El mentor está ocupado, intenta en 1 minuto',
        code: 'MENTOR_BUSY',
        detail: rawMsg,
      });
      return;
    }

    res.status(500).json({
      error: 'No pudimos conectar con el mentor en este momento. Intenta nuevamente.',
      detail: rawMsg,
    });
  }
}
