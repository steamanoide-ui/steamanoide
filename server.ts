import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { CLASS_ACCESS_CODE } from './src/constants/steamConfig.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '4mb' }));

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRandom4(): string {
  let out = '';
  for (let i = 0; i < 4; i += 1) {
    out += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
  }
  return out;
}

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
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

app.post('/api/auth/verify-student', (req, res) => {
  const { mode = 'create', nombre, grado, grupoNumero, codigo } = req.body ?? {};
  const cleanName = typeof nombre === 'string' ? nombre.trim() : '';
  const cleanCode = typeof codigo === 'string' ? codigo.trim().toUpperCase() : '';

  if (cleanName.length < 2 || cleanName.length > 80) {
    res.status(400).json({ error: 'Escribe tu nombre completo (mínimo 2 caracteres).' });
    return;
  }

  if (mode === 'join') {
    const match = cleanCode.match(/^([A-Z0-9_-]{2,15})-G([1-9])-([A-Z0-9]{4})$/);
    if (!match) {
      res.status(400).json({
        error: 'Código inválido. Debe tener el formato grado-grupo-código, por ejemplo 10_5-G1-A7K2.',
      });
      return;
    }

    res.json({
      ok: true,
      mode: 'join',
      nombre: cleanName,
      grado: match[1],
      grupoNumero: Number(match[2]),
      codigoGrupo: cleanCode,
    });
    return;
  }

  const rawGrado = typeof grado === 'string' ? grado.trim().toUpperCase().replace(/\s+/g, '_') : '';
  if (!/^[A-Z0-9_-]{2,15}$/.test(rawGrado)) {
    res.status(400).json({ error: 'Escribe tu grado válido (ejemplo: 10_5 o 9_2).' });
    return;
  }

  const groupNum = Number(grupoNumero);
  if (!Number.isInteger(groupNum) || groupNum < 1 || groupNum > 9) {
    res.status(400).json({ error: 'Selecciona un grupo válido del 1 al 9.' });
    return;
  }

  const expectedClassCode = (process.env.STEAM_ACCESS_CODE || CLASS_ACCESS_CODE).trim().toUpperCase();
  if (!cleanCode || cleanCode !== expectedClassCode) {
    res.status(401).json({ error: 'Clave incorrecta, pídesela a tu profe' });
    return;
  }

  const codigoGrupo = `${rawGrado}-G${groupNum}-${generateRandom4()}`;

  res.json({
    ok: true,
    mode: 'create',
    nombre: cleanName,
    grado: rawGrado,
    grupoNumero: groupNum,
    codigoGrupo,
  });
});

app.post('/api/mentor-chat', async (req, res) => {
  try {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'El mentor inteligente aún no tiene configurada la clave GEMINI_API_KEY en Settings > Secrets.',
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
    } = req.body ?? {};

    const cleanMessage = typeof message === 'string' ? message.trim() : '';
    if (!cleanMessage || cleanMessage.length > 2000) {
      res.status(400).json({ error: 'Escribe una pregunta o idea válida (máximo 2000 caracteres).' });
      return;
    }

    const safeHistory = Array.isArray(history)
      ? history
          .slice(-14)
          .filter(
            (item) =>
              item &&
              typeof item.mensaje === 'string' &&
              (item.rol === 'student' || item.rol === 'mentor')
          )
          .map((item) => ({
            role: item.rol === 'mentor' ? 'model' : 'user',
            parts: [{ text: String(item.mensaje).slice(0, 1200) }],
          }))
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
          `Contexto:`,
          `- Estudiante: ${typeof alumnoNombre === 'string' && alumnoNombre ? alumnoNombre : 'Estudiante'}`,
          `- Grupo: ${typeof grupoNombre === 'string' ? grupoNombre : `Grupo ${grupoNumero ?? '?'}`} ${codigoGrupo ? `(${codigoGrupo})` : ''}`,
          `- Etapa actual: Etapa 1 — Problema`,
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
          `Contexto:`,
          `- Estudiante: ${typeof alumnoNombre === 'string' && alumnoNombre ? alumnoNombre : 'Estudiante'}`,
          `- Grupo: ${typeof grupoNombre === 'string' ? grupoNombre : `Grupo ${grupoNumero ?? '?'}`} ${codigoGrupo ? `(${codigoGrupo})` : ''}`,
          `- Etapa actual: Etapa ${etapaNumero ?? '?'} — ${typeof etapaTitulo === 'string' ? etapaTitulo : ''}`,
          `- Objetivo de la etapa: ${typeof etapaDescripcion === 'string' ? etapaDescripcion : ''}`,
          `- Borrador actual del grupo: "${draftSnippet}"`,
        ].join('\n');

    const contents = [
      ...safeHistory,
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

    res.json({ reply });
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : 'Error al consultar el mentor.';
    console.error('Mentor chat error:', rawMsg);

    if (isModelOverloadedError(err)) {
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
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`STEAMANOIDE server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
