import type { Etapa3RolName, GroupTheme, StageDefinition } from '../types';

// Para cambiar la clave de clase, solo hay que cambiar este texto.
export const CLASS_ACCESS_CODE = "STEAM-2026";

export const GRADE_OPTIONS = [
  '10_1',
  '10_2',
  '10_3',
  '10_4',
  '10_5',
  '10_6',
  '10_7',
  '10_8',
  '11_1',
  '11_2',
  '11_3',
  '11_4',
  '11_5',
  '11_6',
  '11_7',
  '11_8',
  '11_9',
  'PRUEBA_1',
  'PRUEBA_2',
] as const;

export function formatGradoGG_G(raw: string): string {
  const clean = raw.trim().toUpperCase().replace(/\s+/g, '_').replace(/-/g, '_');
  const singleDigitMatch = clean.match(/^(\d)_([A-Z0-9]+)$/);
  if (singleDigitMatch) {
    return `0${singleDigitMatch[1]}_${singleDigitMatch[2]}`;
  }
  return clean;
}

export const MAX_STUDENTS_PER_GROUP = 4;

export const GROUP_THEMES: GroupTheme[] = [
  {
    numero: 1,
    nombreDefault: 'Equipo 1',
    colorName: 'Azul Cobalto',
    hex: '#2563EB',
    hexDark: '#1D4ED8',
    softBg: '#EFF6FF',
    softBorder: '#BFDBFE',
    textAccent: '#1E40AF',
    badgeBg: '#DBEAFE',
    ringClass: 'focus-visible:ring-blue-600',
  },
  {
    numero: 2,
    nombreDefault: 'Equipo 2',
    colorName: 'Verde Esmeralda',
    hex: '#059669',
    hexDark: '#047857',
    softBg: '#ECFDF5',
    softBorder: '#A7F3D0',
    textAccent: '#065F46',
    badgeBg: '#D1FAE5',
    ringClass: 'focus-visible:ring-emerald-600',
  },
  {
    numero: 3,
    nombreDefault: 'Equipo 3',
    colorName: 'Naranja Coral',
    hex: '#EA580C',
    hexDark: '#C2410C',
    softBg: '#FFF7ED',
    softBorder: '#FED7AA',
    textAccent: '#9A3412',
    badgeBg: '#FFEDD5',
    ringClass: 'focus-visible:ring-orange-600',
  },
  {
    numero: 4,
    nombreDefault: 'Equipo 4',
    colorName: 'Violeta Índigo',
    hex: '#7C3AED',
    hexDark: '#6D28D9',
    softBg: '#F5F3FF',
    softBorder: '#DDD6FE',
    textAccent: '#5B21B6',
    badgeBg: '#EDE9FE',
    ringClass: 'focus-visible:ring-violet-600',
  },
  {
    numero: 5,
    nombreDefault: 'Equipo 5',
    colorName: 'Rosa Magenta',
    hex: '#DB2777',
    hexDark: '#BE185D',
    softBg: '#FDF2F8',
    softBorder: '#FBCFE8',
    textAccent: '#9D174D',
    badgeBg: '#FCE7F3',
    ringClass: 'focus-visible:ring-pink-600',
  },
  {
    numero: 6,
    nombreDefault: 'Equipo 6',
    colorName: 'Turquesa Cian',
    hex: '#0891B2',
    hexDark: '#0E7490',
    softBg: '#ECFEFF',
    softBorder: '#A5F3FC',
    textAccent: '#155E75',
    badgeBg: '#CFFAFE',
    ringClass: 'focus-visible:ring-cyan-600',
  },
  {
    numero: 7,
    nombreDefault: 'Equipo 7',
    colorName: 'Ámbar Solar',
    hex: '#D97706',
    hexDark: '#B45309',
    softBg: '#FFFBEB',
    softBorder: '#FDE68A',
    textAccent: '#92400E',
    badgeBg: '#FEF3C7',
    ringClass: 'focus-visible:ring-amber-600',
  },
  {
    numero: 8,
    nombreDefault: 'Equipo 8',
    colorName: 'Rojo Carmesí',
    hex: '#DC2626',
    hexDark: '#B91C1C',
    softBg: '#FEF2F2',
    softBorder: '#FECACA',
    textAccent: '#991B1B',
    badgeBg: '#FEE2E2',
    ringClass: 'focus-visible:ring-red-600',
  },
  {
    numero: 9,
    nombreDefault: 'Equipo 9 - Pruebas Profe',
    colorName: 'Gris Grafito',
    hex: '#334155',
    hexDark: '#1E293B',
    softBg: '#F1F5F9',
    softBorder: '#CBD5E1',
    textAccent: '#1E293B',
    badgeBg: '#E2E8F0',
    ringClass: 'focus-visible:ring-slate-600',
  },
];

export function getGroupTheme(numero: number): GroupTheme {
  return GROUP_THEMES.find((g) => g.numero === numero) ?? GROUP_THEMES[0];
}

export const STAGES: StageDefinition[] = [
  {
    numero: 1,
    titulo: 'Problema',
    nombreCompleto: '1. Problema',
    explicacionCorta:
      'Observen su escuela, barrio o casa y elijan un problema real que valga la pena resolver con ciencia y tecnología. Mientras más concreto sea, mejor solución podrán crear.',
    promptEscritura:
      'Describe cuál es el problema, a quiénes afecta y por qué es importante resolverlo hoy...',
    actividades: [
      { id: 'p1', label: 'Conversar en equipo sobre 3 situaciones que necesitan mejora.' },
      { id: 'p2', label: 'Elegir el reto principal y entrevistar o preguntar a 2 personas afectadas.' },
      { id: 'p3', label: 'Redactar la pregunta reto: "¿Cómo podríamos...?"' },
    ],
    preguntasGuia: [
      '¿Qué situación o problema vieron en su colegio o comunidad?',
      '¿A quién afecta, cuál es la causa y qué podrían probar con STEAM?',
    ],
  },
  {
    numero: 2,
    titulo: 'Propuestas',
    nombreCompleto: '2. Propuestas',
    explicacionCorta:
      'Cada integrante que completó la Etapa 1 sube su propuesta individual con materiales, costo y viabilidad. Luego socializan en el muro del grupo y votan por la mejor idea para avanzar a la Etapa 3.',
    promptEscritura:
      'Describe qué van a construir, materiales, costo aproximado y viabilidad técnica y económica...',
    actividades: [
      { id: 'm1', label: 'Subir tu propuesta individual basada en tu problema de Etapa 1.' },
      { id: 'm2', label: 'Revisar en el muro del grupo las propuestas de tus compañeros.' },
      { id: 'm3', label: 'Votar en la votación abierta del grupo (puedes votar por cualquier propuesta, incluso la tuya).' },
    ],
    preguntasGuia: [
      '¿Qué propuesta resuelve mejor el problema y sí se puede construir en el colegio?',
      '¿Los materiales y el costo aproximado están al alcance del equipo?',
    ],
  },
  {
    numero: 3,
    titulo: 'Hipótesis',
    nombreCompleto: '3. Hipótesis',
    explicacionCorta:
      'Ya tienen lo observado en Etapa 1 y la Pregunta en Etapa 2. Ahora crean su hipótesis.',
    promptEscritura:
      'Redacta tu hipótesis en formato: Si..., entonces..., porque...',
    actividades: [
      { id: 'h1', label: '3.1 Elegir rol en el equipo (LÍDER, ADMINISTRADOR, REDACTOR, COMUNICADOR).' },
      { id: 'h2', label: '3.2 Generar las 4 hipótesis con formato "Si... entonces... porque..." y apoyo del Asesor.' },
      { id: 'h3', label: '3.3 Revisar aportes automáticos, votar por la hipótesis ganadora y enviar al profe.' },
    ],
    preguntasGuia: [
      '¿Qué cambio o acción propones probar en "Si..."?',
      '¿Qué resultado esperas en "entonces..." y qué razón científica lo explica en "porque..."?',
    ],
  },
  {
    numero: 4,
    titulo: 'Materiales',
    nombreCompleto: '4. Materiales',
    explicacionCorta:
      'Planifiquen qué piezas, herramientas y materiales reciclados o electrónicos necesitan antes de armar. Así ahorran tiempo y evitan sorpresas.',
    promptEscritura:
      'Haz la lista de materiales, cantidades, quién trae cada cosa y qué herramientas usarán...',
    actividades: [
      { id: 'mt1', label: 'Listar materiales reutilizables, electrónicos o de papelería con cantidades.' },
      { id: 'mt2', label: 'Asignar qué integrante consigue o trae cada elemento.' },
      { id: 'mt3', label: 'Revisar medidas de seguridad para tijeras, silicona o circuitos.' },
    ],
    preguntasGuia: [
      '¿Pueden reemplazar algún material caro por uno reciclado o más fácil de conseguir?',
      '¿Qué herramientas necesitan supervisión del profe?',
    ],
  },
  {
    numero: 5,
    titulo: 'Modelo',
    nombreCompleto: '5. Modelo',
    explicacionCorta:
      '¡Manos a la obra! Construyan una maqueta o prototipo funcional que demuestre la idea en acción. No tiene que ser perfecto a la primera: tiene que poderse probar.',
    promptEscritura:
      'Cuenta cómo armaron el prototipo, qué retos encontraron al construirlo y cómo los resolvieron...',
    actividades: [
      { id: 'md1', label: 'Construir la estructura base o circuito inicial del prototipo.' },
      { id: 'md2', label: 'Integrar las partes y verificar que se mantenga firme o encienda.' },
      { id: 'md3', label: 'Tomar una foto clara del modelo armado y subirla aquí.' },
    ],
    preguntasGuia: [
      '¿Qué parte del modelo funcionó distinto a como lo habían dibujado?',
      '¿Cómo comprobaron que el ensamblaje es seguro y resistente?',
    ],
  },
  {
    numero: 6,
    titulo: 'Ensayo',
    nombreCompleto: '6. Ensayo',
    explicacionCorta:
      'Pongan a prueba su modelo como verdaderos científicos: midan qué pasa, anoten qué falla y apliquen al menos una mejora real basada en sus pruebas.',
    promptEscritura:
      'Registra las pruebas que hicieron, qué resultados obtuvieron y qué cambiaron para mejorarlo...',
    actividades: [
      { id: 'e1', label: 'Ejecutar 3 pruebas seguidas y anotar si funcionó o falló.' },
      { id: 'e2', label: 'Pedir feedback a otro grupo o al profe.' },
      { id: 'e3', label: 'Aplicar al menos 1 ajuste concreto y volver a probar.' },
    ],
    preguntasGuia: [
      '¿Qué pasó en la prueba donde algo falló y por qué creen que ocurrió?',
      '¿Cómo midieron si su mejora realmente funcionó mejor?',
    ],
  },
  {
    numero: 7,
    titulo: 'Expo',
    nombreCompleto: '7. Expo',
    explicacionCorta:
      'Preparen cómo contar su historia en 2 minutos para la feria STEAM: el problema, cómo lo probaron, su prototipo en vivo y lo que aprendió el equipo.',
    promptEscritura:
      'Escribe el guion corto de presentación (pitch), quién explica cada parte y qué demostrarán en vivo...',
    actividades: [
      { id: 'x1', label: 'Preparar un pitch de 2 minutos repartido entre todo el equipo.' },
      { id: 'x2', label: 'Diseñar un cartel o lámina visual clara con problema, modelo y resultados.' },
      { id: 'x3', label: 'Ensayar la demostración en vivo frente a cronómetro y subir foto final.' },
    ],
    preguntasGuia: [
      '¿Cuál es la frase inicial con la que van a atrapar la atención del público?',
      'Si algo falla durante la demo en vivo, ¿cuál es su plan B?',
    ],
  },
];

export const RUBRIC_CRITERIA = [
  {
    key: 'criterio_problema',
    label: '1. Problema e Investigación',
    desc: 'Claridad del reto real y profundidad de causas.',
  },
  {
    key: 'criterio_mapa',
    label: '2. Mapa y Análisis',
    desc: 'Organización de causas, usuarios y contexto.',
  },
  {
    key: 'criterio_solucion',
    label: '3. Solución y Diseño STEAM',
    desc: 'Originalidad, viabilidad y enfoque científico/técnico.',
  },
  {
    key: 'criterio_prototipo',
    label: '4. Materiales, Modelo y Ensayo',
    desc: 'Construcción del prototipo, pruebas y mejoras iterativas.',
  },
  {
    key: 'criterio_expo',
    label: '5. Comunicación y Expo',
    desc: 'Claridad del pitch, trabajo en equipo y demostración.',
  },
] as const;

export const SUPABASE_SETUP_SQL = `-- Ejecuta este script en el SQL Editor de Supabase (NO borra datos existentes)
-- Actualiza grupos, alumnos, etapas y evaluaciones para códigos únicos, Etapa 1 por alumno y comentarios

ALTER TABLE public.grupos ADD COLUMN IF NOT EXISTS grado TEXT DEFAULT '';
ALTER TABLE public.grupos ADD COLUMN IF NOT EXISTS codigo_grupo TEXT;
ALTER TABLE public.grupos DROP CONSTRAINT IF EXISTS grupos_numero_key;

ALTER TABLE public.alumnos ADD COLUMN IF NOT EXISTS documento TEXT DEFAULT '';
ALTER TABLE public.alumnos ADD COLUMN IF NOT EXISTS grado TEXT DEFAULT '';
ALTER TABLE public.alumnos ADD COLUMN IF NOT EXISTS correo TEXT DEFAULT '';
ALTER TABLE public.alumnos ADD COLUMN IF NOT EXISTS codigo TEXT DEFAULT '';
ALTER TABLE public.alumnos ADD COLUMN IF NOT EXISTS rol TEXT DEFAULT 'alumno';

ALTER TABLE public.etapas ADD COLUMN IF NOT EXISTS codigo_grupo TEXT DEFAULT '';
ALTER TABLE public.etapas ADD COLUMN IF NOT EXISTS alumno_nombre TEXT DEFAULT '';
ALTER TABLE public.etapas ADD COLUMN IF NOT EXISTS comentarios JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.etapas DROP CONSTRAINT IF EXISTS etapas_grupo_numero_etapa_numero_key;

ALTER TABLE public.evaluaciones ADD COLUMN IF NOT EXISTS codigo_grupo TEXT DEFAULT '';
ALTER TABLE public.evaluaciones DROP CONSTRAINT IF EXISTS evaluaciones_grupo_numero_key;

-- Índices únicos recomendados sin sobrescribir Etapa 1 por alumno
CREATE UNIQUE INDEX IF NOT EXISTS idx_grupos_codigo_unico
  ON public.grupos (codigo_grupo) WHERE codigo_grupo IS NOT NULL AND codigo_grupo <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_etapas_etapa1_por_alumno
  ON public.etapas (codigo_grupo, LOWER(alumno_nombre), etapa_numero)
  WHERE etapa_numero = 1 AND codigo_grupo IS NOT NULL AND codigo_grupo <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_etapas_colaborativas_por_grupo
  ON public.etapas (codigo_grupo, etapa_numero)
  WHERE etapa_numero > 1 AND codigo_grupo IS NOT NULL AND codigo_grupo <> '';

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.grupos, public.alumnos, public.etapas, public.evaluaciones TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

ALTER TABLE public.grupos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alumnos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.etapas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluaciones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acceso aula grupos" ON public.grupos;
CREATE POLICY "Acceso aula grupos" ON public.grupos FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acceso aula alumnos" ON public.alumnos;
CREATE POLICY "Acceso aula alumnos" ON public.alumnos FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acceso aula etapas" ON public.etapas;
CREATE POLICY "Acceso aula etapas" ON public.etapas FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acceso aula evaluaciones" ON public.evaluaciones;
CREATE POLICY "Acceso aula evaluaciones" ON public.evaluaciones FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- Tablas nuevas para Etapa 2: Propuestas individuales y Votación del grupo
CREATE TABLE IF NOT EXISTS public.propuestas (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  grupo TEXT NOT NULL DEFAULT '',
  nombre_alumno TEXT NOT NULL DEFAULT '',
  codigo_grupo TEXT NOT NULL DEFAULT '',
  titulo TEXT NOT NULL DEFAULT '',
  descripcion TEXT NOT NULL DEFAULT '',
  materiales TEXT NOT NULL DEFAULT '',
  costo TEXT NOT NULL DEFAULT '',
  viabilidad_tecnica TEXT NOT NULL DEFAULT '',
  viabilidad_economica TEXT NOT NULL DEFAULT '',
  foto_url TEXT DEFAULT '',
  propuesta_activa BOOLEAN NOT NULL DEFAULT FALSE,
  fecha TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.votos_etapa2 (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  grupo TEXT NOT NULL DEFAULT '',
  codigo_grupo TEXT NOT NULL DEFAULT '',
  quien_vota TEXT NOT NULL DEFAULT '',
  propuesta_elegida TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

GRANT ALL ON TABLE public.propuestas, public.votos_etapa2 TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

ALTER TABLE public.propuestas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votos_etapa2 ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acceso aula propuestas" ON public.propuestas;
CREATE POLICY "Acceso aula propuestas" ON public.propuestas FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acceso aula votos_etapa2" ON public.votos_etapa2;
CREATE POLICY "Acceso aula votos_etapa2" ON public.votos_etapa2 FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- Tabla para Etapa 3: Roles e Hipótesis del grupo
CREATE TABLE IF NOT EXISTS public.roles_etapa3 (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  grupo TEXT NOT NULL DEFAULT '',
  codigo_grupo TEXT NOT NULL DEFAULT '',
  estudiante TEXT NOT NULL DEFAULT '',
  rol_principal TEXT NOT NULL DEFAULT '',
  rol_extra TEXT DEFAULT '',
  es_supernumerario BOOLEAN NOT NULL DEFAULT FALSE,
  hipotesis_principal TEXT DEFAULT '',
  hipotesis_extra TEXT DEFAULT '',
  voto_rol TEXT DEFAULT '',
  enviado_profe BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

GRANT ALL ON TABLE public.roles_etapa3 TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

ALTER TABLE public.roles_etapa3 ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acceso aula roles_etapa3" ON public.roles_etapa3;
CREATE POLICY "Acceso aula roles_etapa3" ON public.roles_etapa3 FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);`;

export const ETAPA2_SETUP_SQL = `-- Ejecuta este script en el SQL Editor de Supabase para habilitar la Etapa 2 (sin borrar nada existente)
CREATE TABLE IF NOT EXISTS public.propuestas (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  grupo TEXT NOT NULL DEFAULT '',
  nombre_alumno TEXT NOT NULL DEFAULT '',
  codigo_grupo TEXT NOT NULL DEFAULT '',
  titulo TEXT NOT NULL DEFAULT '',
  descripcion TEXT NOT NULL DEFAULT '',
  materiales TEXT NOT NULL DEFAULT '',
  costo TEXT NOT NULL DEFAULT '',
  viabilidad_tecnica TEXT NOT NULL DEFAULT '',
  viabilidad_economica TEXT NOT NULL DEFAULT '',
  foto_url TEXT DEFAULT '',
  propuesta_activa BOOLEAN NOT NULL DEFAULT FALSE,
  fecha TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.votos_etapa2 (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  grupo TEXT NOT NULL DEFAULT '',
  codigo_grupo TEXT NOT NULL DEFAULT '',
  quien_vota TEXT NOT NULL DEFAULT '',
  propuesta_elegida TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.propuestas, public.votos_etapa2 TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

ALTER TABLE public.propuestas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votos_etapa2 ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acceso aula propuestas" ON public.propuestas;
CREATE POLICY "Acceso aula propuestas" ON public.propuestas FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Acceso aula votos_etapa2" ON public.votos_etapa2;
CREATE POLICY "Acceso aula votos_etapa2" ON public.votos_etapa2 FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);`;

export const ETAPA3_ROLES: {
  id: Etapa3RolName;
  label: string;
  enfoque: string;
}[] = [
  {
    id: 'LÍDER',
    label: 'LÍDER',
    enfoque: 'Coordina al equipo, orienta la meta general y envía el resultado final al profe.',
  },
  {
    id: 'ADMINISTRADOR',
    label: 'ADMINISTRADOR',
    enfoque: 'Evalúa tiempos, recursos, materiales y viabilidad práctica de la hipótesis.',
  },
  {
    id: 'REDACTOR',
    label: 'REDACTOR',
    enfoque: 'Cuida la precisión científica del "Si... entonces... porque..." y los argumentos.',
  },
  {
    id: 'COMUNICADOR',
    label: 'COMUNICADOR',
    enfoque: 'Conecta la hipótesis con las personas afectadas y cómo se explicará en la Expo.',
  },
];

export const ETAPA3_SETUP_SQL = `-- Ejecuta este script en el SQL Editor de Supabase para habilitar roles_etapa3 en Etapa 3
CREATE TABLE IF NOT EXISTS public.roles_etapa3 (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  grupo TEXT NOT NULL DEFAULT '',
  codigo_grupo TEXT NOT NULL DEFAULT '',
  estudiante TEXT NOT NULL DEFAULT '',
  rol_principal TEXT NOT NULL DEFAULT '',
  rol_extra TEXT DEFAULT '',
  es_supernumerario BOOLEAN NOT NULL DEFAULT FALSE,
  hipotesis_principal TEXT DEFAULT '',
  hipotesis_extra TEXT DEFAULT '',
  voto_rol TEXT DEFAULT '',
  enviado_profe BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.roles_etapa3 ADD COLUMN IF NOT EXISTS codigo_grupo TEXT DEFAULT '';
ALTER TABLE public.roles_etapa3 ADD COLUMN IF NOT EXISTS rol_extra TEXT DEFAULT '';
ALTER TABLE public.roles_etapa3 ADD COLUMN IF NOT EXISTS es_supernumerario BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.roles_etapa3 ADD COLUMN IF NOT EXISTS hipotesis_principal TEXT DEFAULT '';
ALTER TABLE public.roles_etapa3 ADD COLUMN IF NOT EXISTS hipotesis_extra TEXT DEFAULT '';
ALTER TABLE public.roles_etapa3 ADD COLUMN IF NOT EXISTS voto_rol TEXT DEFAULT '';
ALTER TABLE public.roles_etapa3 ADD COLUMN IF NOT EXISTS enviado_profe BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.roles_etapa3 ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.roles_etapa3 TO anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

ALTER TABLE public.roles_etapa3 ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acceso aula roles_etapa3" ON public.roles_etapa3;
CREATE POLICY "Acceso aula roles_etapa3" ON public.roles_etapa3 FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);`;