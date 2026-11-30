import 'dotenv/config';
import dotenv from 'dotenv';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config({ path: '.env.local', override: false });
import mentorChatHandler from './api/mentor-chat.ts';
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

app.all('/api/mentor-chat', (req, res) => {
  void mentorChatHandler(req, res);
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
