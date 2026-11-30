import { supabase } from './supabaseClient';
import {
  ETAPA3_ROLES,
  formatGradoGG_G,
  getGroupTheme,
  MAX_STUDENTS_PER_GROUP,
  STAGES,
} from '../constants/steamConfig';
import type {
  AlumnoRecord,
  ChatMensaje,
  Etapa3HypothesisEntry,
  Etapa3RolName,
  Etapa3StatePayload,
  Etapa3VoteEntry,
  EtapaComentario,
  EtapaRecord,
  EvaluacionRecord,
  GrupoRecord,
  PropuestaRecord,
  RolEtapa3Record,
  SupabaseStatus,
  VotoEtapa2Record,
} from '../types';

export interface WorkspaceData {
  status: SupabaseStatus;
  grupos: GrupoRecord[];
  alumnos: AlumnoRecord[];
  etapas: EtapaRecord[];
  evaluaciones: EvaluacionRecord[];
  propuestas: PropuestaRecord[];
  votosEtapa2: VotoEtapa2Record[];
  rolesEtapa3: RolEtapa3Record[];
}

const GROUP_CODE_REGEX = /^[A-Z0-9_-]{2,15}-[EG][1-9]-[A-Z0-9]{4}$/;
const EMBEDDED_CODE_REGEX = /\[([A-Z0-9_-]{2,15}-[EG][1-9]-[A-Z0-9]{4})\]/i;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRandom4(): string {
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < 4; i += 1) {
    out += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  }
  return out;
}

export function generateGroupCode(grado: string, grupoNumero: number): string {
  const cleanGrado = formatGradoGG_G(grado);
  return `${cleanGrado}-E${grupoNumero}-${generateRandom4()}`;
}

export function isValidGroupCode(value: unknown): value is string {
  return typeof value === 'string' && GROUP_CODE_REGEX.test(value.trim().toUpperCase());
}

function extractCodeFromGroupRow(row: Record<string, unknown>): string {
  const direct = String(row.codigo_grupo ?? row.necesidad ?? '').trim().toUpperCase();
  if (isValidGroupCode(direct)) return direct;

  const nombre = String(row.nombre ?? row.name ?? '');
  const embedded = nombre.match(EMBEDDED_CODE_REGEX);
  if (embedded && embedded[1]) {
    const candidate = embedded[1].trim().toUpperCase();
    if (isValidGroupCode(candidate)) return candidate;
  }
  return '';
}

function cleanGroupDisplayName(rawName: string): string {
  return rawName.replace(/\s*\[[A-Z0-9_-]{2,15}-[EG][1-9]-[A-Z0-9]{4}\]/gi, '').trim();
}

function parseArrayField<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === 'string' && val.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function extractGroupNumber(row: Record<string, unknown>, fallbackIdx: number): number {
  const code = extractCodeFromGroupRow(row);
  const codeMatch = code.match(/-[EG]([1-9])-/);
  if (codeMatch) return Number(codeMatch[1]);

  const tipo = String(row.tipo ?? '').trim().toUpperCase();
  const tipoMatch = tipo.match(/^[EG]([1-9])$/);
  if (tipoMatch) return Number(tipoMatch[1]);

  const rawNum = Number(row.numero ?? row.grupo_numero ?? row.num);
  if (Number.isInteger(rawNum) && rawNum >= 1 && rawNum <= 9) return rawNum;

  const nombre = String(row.nombre ?? row.name ?? '');
  const match = nombre.match(/(\d+)/);
  if (match) {
    const n = Number(match[1]);
    if (n >= 1 && n <= 9) return n;
  }
  return Math.min(9, Math.max(1, fallbackIdx + 1));
}

function splitChatAndComments(
  rawChatField: unknown,
  rawCommentsField: unknown
): { chat: ChatMensaje[]; comentarios: EtapaComentario[] } {
  const rawChat = parseArrayField<Record<string, unknown>>(rawChatField);
  const directComments = parseArrayField<EtapaComentario>(rawCommentsField);

  const chat: ChatMensaje[] = [];
  const embeddedComments: EtapaComentario[] = [];

  for (const item of rawChat) {
    if (item && item.rol === 'comment') {
      embeddedComments.push({
        id: String(item.id ?? `c-${Date.now()}`),
        autor: String(item.autor ?? item.alumno_nombre ?? 'Usuario'),
        rol: item.author_role === 'teacher' ? 'teacher' : 'student',
        texto: String(item.texto ?? item.mensaje ?? ''),
        created_at: String(item.created_at ?? new Date().toISOString()),
      });
    } else if (item && (item.rol === 'student' || item.rol === 'mentor')) {
      chat.push({
        id: String(item.id ?? `m-${Date.now()}`),
        rol: item.rol,
        mensaje: String(item.mensaje ?? ''),
        alumno_nombre: String(item.alumno_nombre ?? ''),
        created_at: String(item.created_at ?? new Date().toISOString()),
      });
    }
  }

  const seenIds = new Set<string>();
  const comentarios: EtapaComentario[] = [];
  for (const c of [...directComments, ...embeddedComments]) {
    if (c && c.texto && !seenIds.has(c.id)) {
      seenIds.add(c.id);
      comentarios.push(c);
    }
  }

  comentarios.sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  return { chat, comentarios };
}

export async function fetchAllWorkspaceData(): Promise<WorkspaceData> {
  const [gruposRes, alumnosRes, etapasRes, evalsRes, propuestasRes, votosRes, roles3Res] =
    await Promise.all([
      supabase.from('grupos').select('*').order('id', { ascending: true }),
      supabase.from('alumnos').select('*').order('created_at', { ascending: true }),
      supabase.from('etapas').select('*').order('etapa_numero', { ascending: true }),
      supabase.from('evaluaciones').select('*').order('updated_at', { ascending: false }),
      supabase.from('propuestas').select('*').order('id', { ascending: true }),
      supabase.from('votos_etapa2').select('*').order('id', { ascending: true }),
      supabase.from('roles_etapa3').select('*').order('id', { ascending: true }),
    ]);

  const errors = [
    { table: 'grupos', err: gruposRes.error },
    { table: 'alumnos', err: alumnosRes.error },
    { table: 'etapas', err: etapasRes.error },
    { table: 'evaluaciones', err: evalsRes.error },
  ].filter((x) => x.err !== null);

  const etapa2Errors = [
    { table: 'propuestas', err: propuestasRes.error },
    { table: 'votos_etapa2', err: votosRes.error },
  ].filter((x) => x.err !== null);

  const etapa2MissingTables = etapa2Errors
    .filter(
      (x) =>
        x.err?.code === 'PGRST205' ||
        x.err?.code === '42P01' ||
        x.err?.code === '42501' ||
        x.err?.message?.toLowerCase().includes('permission denied')
    )
    .map((x) => x.table);

  const etapa3MissingTables =
    roles3Res.error &&
    (roles3Res.error.code === 'PGRST205' ||
      roles3Res.error.code === '42P01' ||
      roles3Res.error.code === '42501' ||
      roles3Res.error.message?.toLowerCase().includes('permission denied'))
      ? ['roles_etapa3']
      : [];

  const permissionDenied = errors.some(
    (x) =>
      x.err?.code === '42501' ||
      x.err?.message?.toLowerCase().includes('permission denied')
  );

  const missingTables = errors
    .filter((x) => x.err?.code === 'PGRST205' || x.err?.code === '42P01')
    .map((x) => x.table);

  if (errors.length > 0) {
    return {
      status: {
        connected: false,
        permissionDenied,
        missingTables,
        etapa2MissingTables,
        etapa3MissingTables,
        errorMessage: errors.map((e) => `${e.table}: ${e.err?.message}`).join(' | '),
      },
      grupos: [],
      alumnos: [],
      etapas: [],
      evaluaciones: [],
      propuestas: [],
      votosEtapa2: [],
      rolesEtapa3: [],
    };
  }

  const rawGrupos = (gruposRes.data ?? []) as Record<string, unknown>[];
  const grupos: GrupoRecord[] = rawGrupos.map((row, idx) => {
    const numero = extractGroupNumber(row, idx);
    const theme = getGroupTheme(numero);
    const codigo_grupo = extractCodeFromGroupRow(row);
    const gradoFromCode = codigo_grupo ? codigo_grupo.split(/-[EG]/)[0] : '';
    const grado = String(row.grado ?? gradoFromCode ?? row.tema ?? '').trim();
    const rawNombre = String(row.nombre ?? row.name ?? theme.nombreDefault);

    return {
      id: (row.id as string | number) ?? numero,
      numero,
      nombre: cleanGroupDisplayName(rawNombre) || theme.nombreDefault,
      color: String(row.color ?? theme.hex),
      grado,
      codigo_grupo,
      proyecto_titulo: row.proyecto_titulo ? String(row.proyecto_titulo) : '',
      descripcion: row.descripcion ? String(row.descripcion) : '',
      created_at: row.created_at ? String(row.created_at) : undefined,
    };
  });

  const grupoById = new Map<string, GrupoRecord>();
  grupos.forEach((g) => grupoById.set(String(g.id), g));

  const rawAlumnos = (alumnosRes.data ?? []) as Record<string, unknown>[];
  const alumnos: AlumnoRecord[] = rawAlumnos.map((row) => {
    const linkedGroup =
      row.grupo_id !== undefined && row.grupo_id !== null
        ? grupoById.get(String(row.grupo_id))
        : undefined;
    const gNum = Number(row.grupo_numero) || linkedGroup?.numero || 1;
    return {
      id: row.id as string | number,
      nombre: String(row.nombre ?? row.name ?? ''),
      documento: row.documento ? String(row.documento).trim() : '',
      grado: row.grado ? String(row.grado).trim().toUpperCase() : '',
      correo: row.correo ? String(row.correo).trim() : '',
      grupo_id: (row.grupo_id as string | number | null) ?? null,
      grupo_numero: gNum,
      codigo: row.codigo ? String(row.codigo).trim().toUpperCase() : undefined,
      rol: row.rol ? String(row.rol).trim().toLowerCase() : 'alumno',
      created_at: row.created_at ? String(row.created_at) : undefined,
    };
  });

  // Ensure any coded group present in alumnos (e.g. if grupos only stores id/nombre/numero with unique numero)
  // is represented cleanly in the workspace grupos list pointing to its numeric grupo_id.
  const knownCodes = new Set(
    grupos.map((g) => (g.codigo_grupo || '').trim().toUpperCase()).filter(Boolean)
  );
  for (const al of alumnos) {
    const alCode = (al.codigo || '').trim().toUpperCase();
    if (alCode && isValidGroupCode(alCode) && !knownCodes.has(alCode)) {
      knownCodes.add(alCode);
      const theme = getGroupTheme(al.grupo_numero);
      const gradoFromCode = al.grado || alCode.split(/-[EG]/)[0] || '';
      const linked =
        al.grupo_id !== undefined && al.grupo_id !== null
          ? grupoById.get(String(al.grupo_id))
          : grupos.find((g) => g.numero === al.grupo_numero);
      grupos.push({
        id: linked?.id ?? al.grupo_id ?? al.grupo_numero,
        numero: al.grupo_numero,
        nombre: `Equipo ${al.grupo_numero}${gradoFromCode ? ` · ${gradoFromCode}` : ''}`,
        color: linked?.color || theme.hex,
        grado: gradoFromCode,
        codigo_grupo: alCode,
        proyecto_titulo: linked?.proyecto_titulo || '',
        descripcion: `Grado ${gradoFromCode} · Clave ${alCode}`,
        created_at: al.created_at,
      });
    }
  }

  const rawEtapas = (etapasRes.data ?? []) as Record<string, unknown>[];
  const etapas: EtapaRecord[] = rawEtapas.map((row) => {
    const linkedGroup =
      row.grupo_id !== undefined && row.grupo_id !== null
        ? grupoById.get(String(row.grupo_id))
        : undefined;
    const gNum = Number(row.grupo_numero) || linkedGroup?.numero || 1;
    const eNum = Number(row.etapa_numero ?? row.etapa ?? row.numero ?? 1);
    const codeCandidate = String(row.codigo_grupo ?? linkedGroup?.codigo_grupo ?? '')
      .trim()
      .toUpperCase();
    const { chat, comentarios } = splitChatAndComments(
      row.chat_historial,
      row.comentarios
    );
    const alumnoNombre = String(
      row.alumno_nombre ?? row.creado_por ?? row.ultimo_editor ?? ''
    ).trim();

    return {
      id: row.id as string | number,
      grupo_id: (row.grupo_id as string | number | null) ?? null,
      grupo_numero: gNum,
      codigo_grupo: codeCandidate,
      alumno_nombre: alumnoNombre,
      etapa_numero: eNum,
      titulo: row.titulo
        ? String(row.titulo)
        : STAGES.find((s) => s.numero === eNum)?.titulo ?? '',
      contenido: String(row.contenido ?? row.respuesta ?? row.texto ?? ''),
      foto_url: row.foto_url ? String(row.foto_url) : '',
      actividades_completadas: parseArrayField<string>(row.actividades_completadas),
      completada: Boolean(row.completada),
      chat_historial: chat,
      comentarios,
      ultimo_editor: row.ultimo_editor ? String(row.ultimo_editor) : '',
      creado_por: row.creado_por ? String(row.creado_por) : '',
      updated_at: row.updated_at ? String(row.updated_at) : undefined,
    };
  });

  const rawEvals = (evalsRes.data ?? []) as Record<string, unknown>[];
  const evaluaciones: EvaluacionRecord[] = rawEvals.map((row) => {
    const linkedGroup =
      row.grupo_id !== undefined && row.grupo_id !== null
        ? grupoById.get(String(row.grupo_id))
        : undefined;
    const gNum = Number(row.grupo_numero) || linkedGroup?.numero || 1;
    const c1 = Number(row.criterio_problema ?? 3);
    const c2 = Number(row.criterio_mapa ?? 3);
    const c3 = Number(row.criterio_solucion ?? 3);
    const c4 = Number(row.criterio_prototipo ?? 3);
    const c5 = Number(row.criterio_expo ?? 3);
    const promedio =
      row.promedio !== undefined && row.promedio !== null
        ? Number(row.promedio)
        : Number(((c1 + c2 + c3 + c4 + c5) / 5).toFixed(2));
    return {
      id: row.id as string | number,
      grupo_id: (row.grupo_id as string | number | null) ?? null,
      grupo_numero: gNum,
      codigo_grupo: String(row.codigo_grupo ?? linkedGroup?.codigo_grupo ?? '')
        .trim()
        .toUpperCase(),
      etapa_numero: row.etapa_numero ? Number(row.etapa_numero) : null,
      criterio_problema: c1,
      criterio_mapa: c2,
      criterio_solucion: c3,
      criterio_prototipo: c4,
      criterio_expo: c5,
      promedio,
      notas: String(row.notas ?? row.nota ?? row.observaciones ?? ''),
      evaluador: row.evaluador ? String(row.evaluador) : 'Profe STEAM',
      updated_at: row.updated_at ? String(row.updated_at) : undefined,
    };
  });

  const rawPropuestas = !propuestasRes.error
    ? ((propuestasRes.data ?? []) as Record<string, unknown>[])
    : [];
  const propuestas: PropuestaRecord[] = rawPropuestas.map((row) => ({
    id: row.id as string | number,
    grupo: String(row.grupo ?? '').trim(),
    nombre_alumno: String(row.nombre_alumno ?? '').trim(),
    codigo_grupo: String(row.codigo_grupo ?? '').trim().toUpperCase(),
    titulo: String(row.titulo ?? '').trim(),
    descripcion: String(row.descripcion ?? ''),
    materiales: String(row.materiales ?? ''),
    costo: row.costo !== null && row.costo !== undefined ? String(row.costo) : '',
    viabilidad_tecnica: String(row.viabilidad_tecnica ?? ''),
    viabilidad_economica: String(row.viabilidad_economica ?? ''),
    foto_url: row.foto_url ? String(row.foto_url) : '',
    propuesta_activa: Boolean(row.propuesta_activa),
    fecha: row.fecha ? String(row.fecha) : undefined,
  }));

  const rawVotos = !votosRes.error
    ? ((votosRes.data ?? []) as Record<string, unknown>[])
    : [];
  const votosEtapa2: VotoEtapa2Record[] = rawVotos.map((row) => ({
    id: row.id as string | number | undefined,
    grupo: String(row.grupo ?? '').trim(),
    codigo_grupo: row.codigo_grupo
      ? String(row.codigo_grupo).trim().toUpperCase()
      : undefined,
    quien_vota: String(row.quien_vota ?? '').trim(),
    propuesta_elegida: String(row.propuesta_elegida ?? '').trim(),
    created_at: row.created_at ? String(row.created_at) : undefined,
  }));

  const rawRoles3 = !roles3Res.error
    ? ((roles3Res.data ?? []) as Record<string, unknown>[])
    : [];
  const rolesEtapa3: RolEtapa3Record[] = rawRoles3.map((row) => ({
    id: row.id as string | number | undefined,
    grupo: String(row.grupo ?? '').trim(),
    codigo_grupo: row.codigo_grupo
      ? String(row.codigo_grupo).trim().toUpperCase()
      : undefined,
    estudiante: String(row.estudiante ?? '').trim(),
    rol_principal: normalizeEtapa3Rol(row.rol_principal),
    rol_extra: normalizeEtapa3Rol(row.rol_extra),
    es_supernumerario: Boolean(row.es_supernumerario),
    hipotesis_principal: row.hipotesis_principal ? String(row.hipotesis_principal) : '',
    hipotesis_extra: row.hipotesis_extra ? String(row.hipotesis_extra) : '',
    voto_rol: row.voto_rol ? String(row.voto_rol) : '',
    enviado_profe: Boolean(row.enviado_profe),
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  }));

  return {
    status: {
      connected: true,
      permissionDenied: false,
      missingTables: [],
      etapa2MissingTables,
      etapa3MissingTables,
    },
    grupos,
    alumnos,
    etapas,
    evaluaciones,
    propuestas,
    votosEtapa2,
    rolesEtapa3,
  };
}

export async function createCodedGroupAndEnroll(params: {
  documento: string;
  nombre: string;
  grado: string;
  correo?: string;
  grupoNumero: number;
}): Promise<{ grupo: GrupoRecord; alumno: AlumnoRecord; codigoGrupo: string }> {
  const cleanDoc = params.documento.trim();
  if (cleanDoc.length < 4 || cleanDoc.length > 30) {
    throw new Error('Escribe un número de documento válido (mínimo 4 caracteres).');
  }

  const cleanName = params.nombre.trim();
  if (cleanName.length < 2 || cleanName.length > 80) {
    throw new Error('Escribe tu nombre completo (mínimo 2 caracteres).');
  }

  const cleanGrado = formatGradoGG_G(params.grado);
  const cleanCorreo = (params.correo ?? '').trim();
  const groupNum = Number(params.grupoNumero);
  if (!Number.isInteger(groupNum) || groupNum < 1 || groupNum > 9) {
    throw new Error('Selecciona un equipo válido del 1 al 8 (o 9 de prueba).');
  }

  const [gruposRes, alumnosRes] = await Promise.all([
    supabase.from('grupos').select('*'),
    supabase.from('alumnos').select('*'),
  ]);

  if (gruposRes.error) throw new Error(gruposRes.error.message);
  if (alumnosRes.error) throw new Error(alumnosRes.error.message);

  const groupRows = (gruposRes.data ?? []) as Record<string, unknown>[];
  const alumnoRows = (alumnosRes.data ?? []) as Record<string, unknown>[];
  const prefixE = `${cleanGrado}-E${groupNum}-`;
  const prefixG = `${cleanGrado}-G${groupNum}-`;

  const dupGroup = groupRows.find((r) => {
    const code = extractCodeFromGroupRow(r);
    const rGrado = formatGradoGG_G(String(r.grado ?? r.tema ?? ''));
    const rTipo = String(r.tipo ?? '').trim().toUpperCase();
    return (
      code.startsWith(prefixE) ||
      code.startsWith(prefixG) ||
      (rGrado === cleanGrado && (rTipo === `E${groupNum}` || rTipo === `G${groupNum}`))
    );
  });

  const dupAlumno = alumnoRows.find((r) => {
    const rol = String(r.rol ?? 'alumno').trim().toLowerCase();
    if (rol === 'docente') return false;
    const code = String(r.codigo ?? '').trim().toUpperCase();
    const rGrado = formatGradoGG_G(String(r.grado ?? ''));
    const rNum = Number(r.grupo_numero);
    return (
      code.startsWith(prefixE) ||
      code.startsWith(prefixG) ||
      (rGrado === cleanGrado && rNum === groupNum)
    );
  });

  if (dupGroup || dupAlumno) {
    const existingCode = dupGroup
      ? extractCodeFromGroupRow(dupGroup)
      : String(dupAlumno?.codigo ?? '').trim().toUpperCase();
    throw new Error(
      existingCode
        ? `El Equipo ${groupNum} de ${cleanGrado} ya existe (código: ${existingCode}). Usa "Unirse con código".`
        : `El Equipo ${groupNum} de ${cleanGrado} ya fue creado. Pide el código a tu compañero y usa "Unirse con código".`
    );
  }

  const existingCodes = new Set<string>();
  for (const r of groupRows) {
    const c = extractCodeFromGroupRow(r);
    if (c) existingCodes.add(c);
  }
  for (const r of alumnoRows) {
    const c = String(r.codigo ?? '').trim().toUpperCase();
    if (c) existingCodes.add(c);
  }

  let codigoGrupo = generateGroupCode(cleanGrado, groupNum);
  let attempts = 0;
  while (existingCodes.has(codigoGrupo) && attempts < 25) {
    codigoGrupo = generateGroupCode(cleanGrado, groupNum);
    attempts += 1;
  }

  const theme = getGroupTheme(groupNum);
  const displayName = `Equipo ${groupNum} · ${cleanGrado}`;

  let insertedGrupo: Record<string, unknown> | null = null;

  const richPayload = {
    nombre: displayName,
    numero: groupNum,
    color: theme.hex,
    proyecto_titulo: '',
    descripcion: `Grado ${cleanGrado} · Clave ${codigoGrupo}`,
    grado: cleanGrado,
    codigo_grupo: codigoGrupo,
  };

  const firstAttempt = await supabase
    .from('grupos')
    .insert(richPayload)
    .select()
    .single();

  if (!firstAttempt.error && firstAttempt.data) {
    insertedGrupo = firstAttempt.data as Record<string, unknown>;
  } else if (
    firstAttempt.error &&
    (firstAttempt.error.code === 'PGRST204' ||
      firstAttempt.error.message.toLowerCase().includes('column'))
  ) {
    // Table grupos only has (id, nombre, numero) -> store code safely inside nombre tag as well
    const minimalAttempt = await supabase
      .from('grupos')
      .insert({
        nombre: `${displayName} [${codigoGrupo}]`,
        numero: groupNum,
      })
      .select()
      .single();

    if (!minimalAttempt.error && minimalAttempt.data) {
      insertedGrupo = minimalAttempt.data as Record<string, unknown>;
    } else if (minimalAttempt.error?.code === '23505') {
      const existingBase = groupRows.find((r) => Number(r.numero) === groupNum);
      if (!existingBase) throw new Error(minimalAttempt.error.message);
      insertedGrupo = existingBase;
    } else if (minimalAttempt.error) {
      throw new Error(minimalAttempt.error.message);
    }
  } else if (firstAttempt.error?.code === '23505') {
    const existingBase = groupRows.find((r) => Number(r.numero) === groupNum);
    if (!existingBase) throw new Error(firstAttempt.error.message);
    insertedGrupo = existingBase;
  } else if (firstAttempt.error) {
    throw new Error(firstAttempt.error.message);
  }

  if (!insertedGrupo || insertedGrupo.id === undefined || insertedGrupo.id === null) {
    throw new Error('No se pudo obtener el ID del grupo creado en Supabase.');
  }

  const grupoId = Number(insertedGrupo.id);

  const { data: alumnoData, error: alErr } = await supabase
    .from('alumnos')
    .insert({
      nombre: cleanName,
      documento: cleanDoc,
      grado: cleanGrado,
      correo: cleanCorreo,
      grupo_id: grupoId,
      grupo_numero: groupNum,
      codigo: codigoGrupo,
      rol: 'alumno',
    })
    .select()
    .single();

  if (alErr) throw new Error(alErr.message);

  return {
    grupo: {
      id: grupoId,
      numero: groupNum,
      nombre: displayName,
      color: theme.hex,
      grado: cleanGrado,
      codigo_grupo: codigoGrupo,
      proyecto_titulo: '',
    },
    alumno: alumnoData as AlumnoRecord,
    codigoGrupo,
  };
}

export async function joinGroupWithCode(params: {
  documento: string;
  nombre: string;
  grado: string;
  correo?: string;
  codigoGrupo: string;
}): Promise<{ grupo: GrupoRecord; alumno: AlumnoRecord }> {
  const cleanDoc = params.documento.trim();
  if (cleanDoc.length < 4 || cleanDoc.length > 30) {
    throw new Error('Escribe un número de documento válido (mínimo 4 caracteres).');
  }

  const cleanName = params.nombre.trim();
  if (cleanName.length < 2 || cleanName.length > 80) {
    throw new Error('Escribe tu nombre completo (mínimo 2 caracteres).');
  }

  const cleanGrado = params.grado.trim().toUpperCase();
  const cleanCorreo = (params.correo ?? '').trim();
  const cleanCode = params.codigoGrupo.trim().toUpperCase();
  if (!cleanCode) {
    throw new Error('Escribe la clave del grupo que te dio tu compañero.');
  }

  const [gruposRes, alumnosRes] = await Promise.all([
    supabase.from('grupos').select('*'),
    supabase.from('alumnos').select('*'),
  ]);

  if (gruposRes.error) throw new Error(gruposRes.error.message);
  if (alumnosRes.error) throw new Error(alumnosRes.error.message);

  const groupRows = (gruposRes.data ?? []) as Record<string, unknown>[];
  const alumnoRows = (alumnosRes.data ?? []) as Record<string, unknown>[];

  const matchedGroupRow = groupRows.find(
    (r) => extractCodeFromGroupRow(r) === cleanCode
  );
  const alumnosWithCode = alumnoRows.filter(
    (r) => String(r.codigo ?? '').trim().toUpperCase() === cleanCode
  );

  if (!matchedGroupRow && alumnosWithCode.length === 0) {
    throw new Error(
      `No existe ningún grupo con la clave ${cleanCode}. Verifica la clave o crea un grupo nuevo.`
    );
  }

  const refAlumno = alumnosWithCode[0];
  const fallbackGroupRow =
    matchedGroupRow ||
    (refAlumno?.grupo_id !== undefined && refAlumno?.grupo_id !== null
      ? groupRows.find((r) => Number(r.id) === Number(refAlumno.grupo_id))
      : undefined) ||
    (refAlumno?.grupo_numero
      ? groupRows.find((r) => Number(r.numero) === Number(refAlumno.grupo_numero))
      : undefined);

  const grupoNum = matchedGroupRow
    ? extractGroupNumber(matchedGroupRow, 0)
    : Number(refAlumno?.grupo_numero) ||
      (fallbackGroupRow ? extractGroupNumber(fallbackGroupRow, 0) : 1);

  const grupoId = Number(
    matchedGroupRow?.id ?? refAlumno?.grupo_id ?? fallbackGroupRow?.id
  );
  if (!Number.isFinite(grupoId)) {
    throw new Error('No se pudo encontrar el ID del grupo en Supabase.');
  }

  const grado =
    String(
      matchedGroupRow?.grado ??
        refAlumno?.grado ??
        cleanCode.split(/-[EG]/)[0] ??
        cleanGrado
    ).trim() || cleanGrado;

  const studentMembers = alumnosWithCode.filter(
    (r) => String(r.rol ?? 'alumno').trim().toLowerCase() !== 'docente'
  );

  const existingSameDoc = studentMembers.find(
    (r) => String(r.documento ?? '').trim().toLowerCase() === cleanDoc.toLowerCase()
  );

  let alumno: AlumnoRecord;
  if (existingSameDoc) {
    alumno = existingSameDoc as unknown as AlumnoRecord;
  } else {
    if (studentMembers.length >= MAX_STUDENTS_PER_GROUP) {
      throw new Error('Este grupo ya está lleno, máximo 4 alumnos');
    }

    const { data: insertedAl, error: insAlErr } = await supabase
      .from('alumnos')
      .insert({
        nombre: cleanName,
        documento: cleanDoc,
        grado: cleanGrado,
        correo: cleanCorreo,
        grupo_id: grupoId,
        grupo_numero: grupoNum,
        codigo: cleanCode,
        rol: 'alumno',
      })
      .select()
      .single();

    if (insAlErr) throw new Error(insAlErr.message);
    alumno = insertedAl as AlumnoRecord;
  }

  const rawNombre = String(
    matchedGroupRow?.nombre ?? fallbackGroupRow?.nombre ?? `Grupo ${grupoNum} · ${grado}`
  );

  return {
    grupo: {
      id: grupoId,
      numero: grupoNum,
      nombre: cleanGroupDisplayName(rawNombre) || `Grupo ${grupoNum} · ${grado}`,
      color: String(
        matchedGroupRow?.color ??
          fallbackGroupRow?.color ??
          getGroupTheme(grupoNum).hex
      ),
      grado,
      codigo_grupo: cleanCode,
      proyecto_titulo: matchedGroupRow?.proyecto_titulo
        ? String(matchedGroupRow.proyecto_titulo)
        : '',
    },
    alumno,
  };
}

export async function loginReturningStudent(params: {
  documento: string;
  codigoGrupo: string;
}): Promise<{ grupo: GrupoRecord; alumno: AlumnoRecord }> {
  const cleanDoc = params.documento.trim();
  const cleanCode = params.codigoGrupo.trim().toUpperCase();

  if (cleanDoc.length < 4) {
    throw new Error('Escribe tu número de documento para ingresar.');
  }
  if (!cleanCode) {
    throw new Error('Escribe la clave de tu grupo.');
  }

  const [alumnosRes, gruposRes] = await Promise.all([
    supabase.from('alumnos').select('*').ilike('codigo', cleanCode),
    supabase.from('grupos').select('*'),
  ]);

  if (alumnosRes.error) throw new Error(alumnosRes.error.message);
  if (gruposRes.error) throw new Error(gruposRes.error.message);

  const alumnoRows = (alumnosRes.data ?? []) as Record<string, unknown>[];
  const matchedAlumno = alumnoRows.find(
    (r) => String(r.documento ?? '').trim().toLowerCase() === cleanDoc.toLowerCase()
  );

  if (!matchedAlumno) {
    throw new Error(
      'No encontramos ese documento matriculado con esa clave de grupo. Verifica tus datos o matricúlate primero.'
    );
  }

  const groupRows = (gruposRes.data ?? []) as Record<string, unknown>[];
  const matchedGroup =
    groupRows.find((g) => extractCodeFromGroupRow(g) === cleanCode) ||
    groupRows.find((g) => Number(g.id) === Number(matchedAlumno.grupo_id)) ||
    groupRows.find((g) => Number(g.numero) === Number(matchedAlumno.grupo_numero));

  const grupoNum =
    Number(matchedAlumno.grupo_numero) ||
    (matchedGroup ? extractGroupNumber(matchedGroup, 0) : 1);
  const grupoId = Number(matchedAlumno.grupo_id ?? matchedGroup?.id);
  const grado = String(
    matchedAlumno.grado ?? matchedGroup?.grado ?? cleanCode.split(/-[EG]/)[0] ?? ''
  ).trim();
  const rawNombre = String(
    matchedGroup?.nombre ?? `Equipo ${grupoNum}${grado ? ` · ${grado}` : ''}`
  );

  return {
    grupo: {
      id: Number.isFinite(grupoId) ? grupoId : grupoNum,
      numero: grupoNum,
      nombre: cleanGroupDisplayName(rawNombre) || `Grupo ${grupoNum}`,
      color: String(matchedGroup?.color ?? getGroupTheme(grupoNum).hex),
      grado,
      codigo_grupo: cleanCode,
      proyecto_titulo: matchedGroup?.proyecto_titulo
        ? String(matchedGroup.proyecto_titulo)
        : '',
    },
    alumno: matchedAlumno as unknown as AlumnoRecord,
  };
}

export async function ensureGrupoRecord(
  grupoNumero: number,
  grupoId?: string | number
): Promise<GrupoRecord> {
  if (
    grupoId !== undefined &&
    grupoId !== null &&
    (typeof grupoId === 'number' || /^\d+$/.test(String(grupoId)))
  ) {
    const { data: byId } = await supabase
      .from('grupos')
      .select('*')
      .eq('id', Number(grupoId))
      .maybeSingle();
    if (byId) return byId as GrupoRecord;
  }

  const theme = getGroupTheme(grupoNumero);
  const { data: existing, error: selErr } = await supabase
    .from('grupos')
    .select('*')
    .eq('numero', grupoNumero)
    .maybeSingle();

  if (selErr) throw new Error(selErr.message);
  if (existing) return existing as GrupoRecord;

  const { data: inserted, error: insErr } = await supabase
    .from('grupos')
    .insert({
      numero: grupoNumero,
      nombre: theme.nombreDefault,
      color: theme.hex,
    })
    .select()
    .single();

  if (insErr) {
    if (insErr.code === 'PGRST204' || insErr.message.toLowerCase().includes('column')) {
      const retry = await supabase
        .from('grupos')
        .insert({ numero: grupoNumero, nombre: theme.nombreDefault })
        .select()
        .single();
      if (retry.error) throw new Error(retry.error.message);
      return retry.data as GrupoRecord;
    }
    throw new Error(insErr.message);
  }
  return inserted as GrupoRecord;
}

export async function saveEtapaToSupabase(params: {
  grupoId?: string | number;
  grupoNumero: number;
  codigoGrupo?: string;
  alumnoNombre?: string;
  etapaNumero: number;
  titulo: string;
  contenido: string;
  foto_url: string;
  actividades_completadas: string[];
  completada: boolean;
  chat_historial: ChatMensaje[];
  comentarios?: EtapaComentario[];
  ultimo_editor: string;
  etapa3State?: Etapa3StatePayload;
}): Promise<EtapaRecord> {
  const grupo = await ensureGrupoRecord(params.grupoNumero, params.grupoId);
  const cleanCode = (params.codigoGrupo || '').trim().toUpperCase();
  const cleanStudent = (params.alumnoNombre || params.ultimo_editor || '').trim();
  const isStageOne = params.etapaNumero === 1;

  // Query existing etapa rows for this group & stage
  const { data: candidates, error: findErr } = await supabase
    .from('etapas')
    .select('*')
    .eq('etapa_numero', params.etapaNumero);

  if (findErr) throw new Error(findErr.message);

  const rows = (candidates ?? []) as Record<string, unknown>[];

  const matchingRow = rows.find((r) => {
    const rowCode = String(r.codigo_grupo ?? '').trim().toUpperCase();
    const sameGroup = cleanCode
      ? rowCode
        ? rowCode === cleanCode
        : String(r.grupo_id) === String(grupo.id)
      : String(r.grupo_id) === String(grupo.id) ||
        (!rowCode && Number(r.grupo_numero) === params.grupoNumero);

    if (!sameGroup) return false;

    if (isStageOne) {
      const rowOwner = String(
        r.alumno_nombre ?? r.creado_por ?? r.ultimo_editor ?? ''
      )
        .trim()
        .toLowerCase();
      return rowOwner === cleanStudent.toLowerCase();
    }

    return true;
  });

  const existingRawChat = parseArrayField<Record<string, unknown>>(
    matchingRow?.chat_historial
  );
  const existingEtapa3Entry = existingRawChat.find(
    (item) => item && item.rol === 'etapa3_state'
  );
  const etapa3Entries: Record<string, unknown>[] = params.etapa3State
    ? [
        {
          id: 'etapa3-state',
          rol: 'etapa3_state',
          payload: params.etapa3State,
          updated_at: new Date().toISOString(),
        },
      ]
    : existingEtapa3Entry
    ? [existingEtapa3Entry]
    : [];

  const mergedChatHistorial = [...params.chat_historial, ...etapa3Entries];

  const basePayload: Record<string, unknown> = {
    grupo_id: grupo.id,
    grupo_numero: params.grupoNumero,
    etapa_numero: params.etapaNumero,
    titulo: params.titulo,
    contenido: params.contenido,
    foto_url: params.foto_url,
    actividades_completadas: params.actividades_completadas,
    completada: params.completada,
    chat_historial: mergedChatHistorial,
    ultimo_editor: params.ultimo_editor,
    creado_por: isStageOne ? cleanStudent : params.ultimo_editor,
    updated_at: new Date().toISOString(),
  };

  const extendedPayload: Record<string, unknown> = {
    ...basePayload,
    codigo_grupo: cleanCode,
    alumno_nombre: isStageOne ? cleanStudent : '',
    comentarios: params.comentarios ?? [],
  };

  const executeWrite = async (payload: Record<string, unknown>) => {
    if (matchingRow?.id) {
      return supabase
        .from('etapas')
        .update(payload)
        .eq('id', matchingRow.id)
        .select()
        .single();
    }
    return supabase.from('etapas').insert(payload).select().single();
  };

  let res = await executeWrite(extendedPayload);

  if (res.error) {
    // Missing new columns (codigo_grupo / alumno_nombre / comentarios) -> fallback storing comments inside chat_historial safely
    if (
      res.error.code === 'PGRST204' ||
      res.error.message.toLowerCase().includes('column')
    ) {
      const commentEntries = (params.comentarios ?? []).map((c) => ({
        id: c.id,
        rol: 'comment',
        autor: c.autor,
        author_role: c.rol,
        texto: c.texto,
        alumno_nombre: c.autor,
        mensaje: c.texto,
        created_at: c.created_at,
      }));
      const compatPayload = {
        ...basePayload,
        chat_historial: [...params.chat_historial, ...commentEntries, ...etapa3Entries],
      };
      res = await executeWrite(compatPayload);
    }
  }

  if (res.error) {
    if (res.error.code === '23505') {
      throw new Error(
        'NEEDS_MIGRATION_SQL: Tu tabla etapas en Supabase todavía tiene la restricción única antigua que impide guardar 1 fila por alumno en Etapa 1. Ejecuta el script SQL de actualización arriba.'
      );
    }
    throw new Error(res.error.message);
  }

  return res.data as EtapaRecord;
}

export async function updateGrupoProyecto(params: {
  grupoId?: string | number;
  grupoNumero: number;
  nombre?: string;
  proyecto_titulo: string;
}): Promise<GrupoRecord> {
  const grupo = await ensureGrupoRecord(params.grupoNumero, params.grupoId);
  const { data, error } = await supabase
    .from('grupos')
    .update({
      nombre: params.nombre?.trim() || grupo.nombre,
      proyecto_titulo: params.proyecto_titulo.trim(),
    })
    .eq('id', grupo.id)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data as GrupoRecord;
}

export async function saveEvaluacionToSupabase(params: {
  grupoId?: string | number;
  grupoNumero: number;
  codigoGrupo?: string;
  criterio_problema: number;
  criterio_mapa: number;
  criterio_solucion: number;
  criterio_prototipo: number;
  criterio_expo: number;
  notas: string;
  evaluador: string;
}): Promise<EvaluacionRecord> {
  const grupo = await ensureGrupoRecord(params.grupoNumero, params.grupoId);
  const cleanCode = (params.codigoGrupo || '').trim().toUpperCase();
  const promedio = Number(
    (
      (params.criterio_problema +
        params.criterio_mapa +
        params.criterio_solucion +
        params.criterio_prototipo +
        params.criterio_expo) /
      5
    ).toFixed(2)
  );

  const { data: existingList, error: findErr } = await supabase
    .from('evaluaciones')
    .select('*');
  if (findErr) throw new Error(findErr.message);

  const existing = (existingList ?? []).find((r: Record<string, unknown>) => {
    if (cleanCode && String(r.codigo_grupo ?? '').toUpperCase() === cleanCode) return true;
    if (String(r.grupo_id) === String(grupo.id)) return true;
    return !cleanCode && Number(r.grupo_numero) === params.grupoNumero;
  }) as { id?: string | number } | undefined;

  const basePayload: Record<string, unknown> = {
    grupo_id: grupo.id,
    grupo_numero: params.grupoNumero,
    criterio_problema: params.criterio_problema,
    criterio_mapa: params.criterio_mapa,
    criterio_solucion: params.criterio_solucion,
    criterio_prototipo: params.criterio_prototipo,
    criterio_expo: params.criterio_expo,
    promedio,
    notas: params.notas,
    evaluador: params.evaluador,
    updated_at: new Date().toISOString(),
  };

  const fullPayload = { ...basePayload, codigo_grupo: cleanCode };

  const execEval = (payload: Record<string, unknown>) =>
    existing?.id
      ? supabase.from('evaluaciones').update(payload).eq('id', existing.id).select().single()
      : supabase.from('evaluaciones').insert(payload).select().single();

  let res = await execEval(fullPayload);
  if (
    res.error &&
    (res.error.code === 'PGRST204' || res.error.message.includes('column'))
  ) {
    res = await execEval(basePayload);
  }
  if (res.error) throw new Error(res.error.message);
  return res.data as EvaluacionRecord;
}

export async function compressAndUploadPhoto(
  file: File,
  grupoNumero: number,
  etapaNumero: number
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Archivo de imagen inválido.'));
      img.onload = () => {
        const maxWidth = 960;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });

  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const filePath = `grupo-${grupoNumero}/etapa-${etapaNumero}-${Date.now()}.jpg`;
    const { data, error } = await supabase.storage
      .from('evidencias')
      .upload(filePath, blob, { contentType: 'image/jpeg', upsert: true });

    if (!error && data?.path) {
      const { data: publicUrlData } = supabase.storage.from('evidencias').getPublicUrl(data.path);
      if (publicUrlData?.publicUrl) {
        return publicUrlData.publicUrl;
      }
    }
  } catch {
    // Fallback cleanly to compressed data URL stored in etapas.foto_url
  }

  return dataUrl;
}

export function matchesGroupScope(
  item: { codigo_grupo?: string; grupo?: string },
  codigoGrupo: string,
  grupoNumero: number
): boolean {
  const cleanCode = codigoGrupo.trim().toUpperCase();
  const itemCode = (item.codigo_grupo || '').trim().toUpperCase();
  const itemGrupo = (item.grupo || '').trim().toUpperCase();

  if (cleanCode) {
    return itemCode === cleanCode || itemGrupo === cleanCode;
  }
  const legacyLabel = `GRUPO ${grupoNumero}`;
  return !itemCode && itemGrupo === legacyLabel;
}

function computeVoteResolution(
  groupPropuestas: PropuestaRecord[],
  studentVotes: VotoEtapa2Record[]
): {
  voteCounts: Record<string, number>;
  voteWinner: PropuestaRecord | null;
  isTie: boolean;
  tiedProposals: PropuestaRecord[];
  needsConsensus: boolean;
  consensusCandidate: PropuestaRecord | null;
} {
  const voteCounts: Record<string, number> = {};
  for (const p of groupPropuestas) {
    voteCounts[String(p.id)] = 0;
  }

  for (const v of studentVotes) {
    const matched = groupPropuestas.find(
      (p) =>
        String(p.id) === v.propuesta_elegida ||
        p.titulo.trim().toLowerCase() === v.propuesta_elegida.trim().toLowerCase()
    );
    if (matched) {
      const key = String(matched.id);
      voteCounts[key] = (voteCounts[key] ?? 0) + 1;
    }
  }

  if (studentVotes.length >= MAX_STUDENTS_PER_GROUP && groupPropuestas.length > 0) {
    let maxVotes = 0;
    for (const p of groupPropuestas) {
      const c = voteCounts[String(p.id)] ?? 0;
      if (c > maxVotes) maxVotes = c;
    }
    if (maxVotes > 0) {
      const leaders = groupPropuestas.filter(
        (p) => (voteCounts[String(p.id)] ?? 0) === maxVotes
      );
      if (leaders.length === 1) {
        const allVotedSame =
          (voteCounts[String(leaders[0].id)] ?? 0) === studentVotes.length;
        if (allVotedSame) {
          return {
            voteCounts,
            voteWinner: null,
            isTie: false,
            tiedProposals: [],
            needsConsensus: true,
            consensusCandidate: leaders[0],
          };
        }
        return {
          voteCounts,
          voteWinner: leaders[0],
          isTie: false,
          tiedProposals: [],
          needsConsensus: false,
          consensusCandidate: null,
        };
      }
      if (leaders.length > 1) {
        return {
          voteCounts,
          voteWinner: null,
          isTie: true,
          tiedProposals: leaders,
          needsConsensus: false,
          consensusCandidate: null,
        };
      }
    }
  }

  return {
    voteCounts,
    voteWinner: null,
    isTie: false,
    tiedProposals: [],
    needsConsensus: false,
    consensusCandidate: null,
  };
}

export function resolveEtapa2GroupState(
  groupPropuestas: PropuestaRecord[],
  groupVotos: VotoEtapa2Record[]
): {
  voteCounts: Record<string, number>;
  studentVotes: VotoEtapa2Record[];
  winner: PropuestaRecord | null;
  isTie: boolean;
  tiedProposals: PropuestaRecord[];
  needsConsensus: boolean;
  consensusCandidate: PropuestaRecord | null;
} {
  const studentVotes = groupVotos.filter(
    (v) => v.quien_vota.trim().toUpperCase() !== '__PROFE_GANADORA__'
  );

  const voteRes = computeVoteResolution(groupPropuestas, studentVotes);
  const explicitlyActive =
    groupPropuestas.find((p) => p.propuesta_activa === true) ?? null;

  if (explicitlyActive) {
    return {
      voteCounts: voteRes.voteCounts,
      studentVotes,
      winner: explicitlyActive,
      isTie: false,
      tiedProposals: [],
      needsConsensus: false,
      consensusCandidate: null,
    };
  }

  return {
    voteCounts: voteRes.voteCounts,
    studentVotes,
    winner: voteRes.voteWinner,
    isTie: voteRes.isTie,
    tiedProposals: voteRes.tiedProposals,
    needsConsensus: voteRes.needsConsensus,
    consensusCandidate: voteRes.consensusCandidate,
  };
}

export async function savePropuestaToSupabase(params: {
  grupoNumero: number;
  codigoGrupo?: string;
  nombreAlumno: string;
  titulo: string;
  descripcion: string;
  materiales: string;
  costo: string;
  viabilidadTecnica: string;
  viabilidadEconomica: string;
  fotoUrl?: string;
}): Promise<PropuestaRecord> {
  const cleanCode = (params.codigoGrupo || '').trim().toUpperCase();
  const grupoLabel = cleanCode || `Grupo ${params.grupoNumero}`;
  const cleanAlumno = params.nombreAlumno.trim();

  const { data: existingRows, error: findErr } = await supabase
    .from('propuestas')
    .select('*');
  if (findErr) throw new Error(findErr.message);

  const existing = ((existingRows ?? []) as Record<string, unknown>[]).find((r) => {
    const sameGroup = matchesGroupScope(
      {
        codigo_grupo: String(r.codigo_grupo ?? ''),
        grupo: String(r.grupo ?? ''),
      },
      cleanCode,
      params.grupoNumero
    );
    const sameStudent =
      String(r.nombre_alumno ?? '').trim().toLowerCase() === cleanAlumno.toLowerCase();
    return sameGroup && sameStudent;
  });

  const corePayload: Record<string, unknown> = {
    grupo: grupoLabel,
    nombre_alumno: cleanAlumno,
    codigo_grupo: cleanCode,
    titulo: params.titulo.trim(),
    descripcion: params.descripcion.trim(),
    materiales: params.materiales.trim(),
    costo: params.costo.trim(),
    viabilidad_tecnica: params.viabilidadTecnica.trim(),
    viabilidad_economica: params.viabilidadEconomica.trim(),
    fecha: new Date().toISOString(),
  };

  const extendedPayload: Record<string, unknown> = {
    ...corePayload,
    foto_url: params.fotoUrl ?? '',
  };

  const execWrite = (payload: Record<string, unknown>) =>
    existing?.id
      ? supabase.from('propuestas').update(payload).eq('id', existing.id).select().single()
      : supabase.from('propuestas').insert(payload).select().single();

  let res = await execWrite(extendedPayload);
  if (
    res.error &&
    (res.error.code === 'PGRST204' ||
      res.error.message.toLowerCase().includes('column'))
  ) {
    res = await execWrite(corePayload);
  }
  if (res.error) throw new Error(res.error.message);
  return res.data as PropuestaRecord;
}

export async function castVotoEtapa2ToSupabase(params: {
  grupoNumero: number;
  codigoGrupo?: string;
  quienVota: string;
  propuestaId: string | number;
  propuestaAutor: string;
}): Promise<VotoEtapa2Record> {
  const cleanVoter = params.quienVota.trim();
  const cleanCode = (params.codigoGrupo || '').trim().toUpperCase();
  const grupoLabel = cleanCode || `Grupo ${params.grupoNumero}`;
  const targetIdStr = String(params.propuestaId);

  const { data: allVotes, error: findErr } = await supabase
    .from('votos_etapa2')
    .select('*');
  if (findErr) throw new Error(findErr.message);

  const existing = ((allVotes ?? []) as Record<string, unknown>[]).find((r) => {
    const sameGroup = matchesGroupScope(
      {
        codigo_grupo: String(r.codigo_grupo ?? ''),
        grupo: String(r.grupo ?? ''),
      },
      cleanCode,
      params.grupoNumero
    );
    const sameVoter =
      String(r.quien_vota ?? '').trim().toLowerCase() === cleanVoter.toLowerCase();
    return sameGroup && sameVoter;
  });

  if (existing && String(existing.propuesta_elegida ?? '') === targetIdStr) {
    throw new Error('Ya votaste por esta propuesta (solo puedes votar una vez por propuesta).');
  }

  const corePayload: Record<string, unknown> = {
    grupo: grupoLabel,
    quien_vota: cleanVoter,
    propuesta_elegida: targetIdStr,
  };
  const extendedPayload: Record<string, unknown> = {
    ...corePayload,
    codigo_grupo: cleanCode,
  };

  const execWrite = (payload: Record<string, unknown>) =>
    existing?.id
      ? supabase.from('votos_etapa2').update(payload).eq('id', existing.id).select().single()
      : supabase.from('votos_etapa2').insert(payload).select().single();

  let res = await execWrite(extendedPayload);
  if (
    res.error &&
    (res.error.code === 'PGRST204' ||
      res.error.message.toLowerCase().includes('column'))
  ) {
    res = await execWrite(corePayload);
  }
  if (res.error) throw new Error(res.error.message);

  // Sync public.propuestas.propuesta_activa automatically when voting resolves a winner
  const [{ data: latestProps, error: lpErr }, { data: latestVotes, error: lvErr }] =
    await Promise.all([
      supabase.from('propuestas').select('*'),
      supabase.from('votos_etapa2').select('*'),
    ]);

  if (!lpErr && !lvErr) {
    const groupProps: PropuestaRecord[] = ((latestProps ?? []) as Record<string, unknown>[])
      .filter((r) =>
        matchesGroupScope(
          {
            codigo_grupo: String(r.codigo_grupo ?? ''),
            grupo: String(r.grupo ?? ''),
          },
          cleanCode,
          params.grupoNumero
        )
      )
      .map((r) => ({
        id: r.id as string | number,
        grupo: String(r.grupo ?? ''),
        nombre_alumno: String(r.nombre_alumno ?? ''),
        codigo_grupo: String(r.codigo_grupo ?? '').trim().toUpperCase(),
        titulo: String(r.titulo ?? ''),
        descripcion: String(r.descripcion ?? ''),
        materiales: String(r.materiales ?? ''),
        costo: String(r.costo ?? ''),
        viabilidad_tecnica: String(r.viabilidad_tecnica ?? ''),
        viabilidad_economica: String(r.viabilidad_economica ?? ''),
        propuesta_activa: Boolean(r.propuesta_activa),
      }));

    const groupVotes: VotoEtapa2Record[] = ((latestVotes ?? []) as Record<string, unknown>[])
      .filter((r) =>
        matchesGroupScope(
          {
            codigo_grupo: String(r.codigo_grupo ?? ''),
            grupo: String(r.grupo ?? ''),
          },
          cleanCode,
          params.grupoNumero
        )
      )
      .filter((r) => String(r.quien_vota ?? '').trim().toUpperCase() !== '__PROFE_GANADORA__')
      .map((r) => ({
        id: r.id as string | number | undefined,
        grupo: String(r.grupo ?? ''),
        codigo_grupo: r.codigo_grupo
          ? String(r.codigo_grupo).trim().toUpperCase()
          : undefined,
        quien_vota: String(r.quien_vota ?? ''),
        propuesta_elegida: String(r.propuesta_elegida ?? ''),
      }));

    const voteRes = computeVoteResolution(groupProps, groupVotes);
    if (voteRes.voteWinner) {
      await setPropuestaGanadoraToSupabase({
        grupoNumero: params.grupoNumero,
        codigoGrupo: cleanCode,
        propuestaId: voteRes.voteWinner.id,
        propuestaTitulo: voteRes.voteWinner.titulo,
      });
    } else if (groupVotes.length >= MAX_STUDENTS_PER_GROUP && (voteRes.isTie || voteRes.needsConsensus)) {
      // If vote updates resulted in a tie or pending consensus, ensure none remains TRUE
      const { error: clearErr } = await supabase
        .from('propuestas')
        .update({ propuesta_activa: false })
        .eq('grupo', grupoLabel);
      if (clearErr) {
        throw new Error(clearErr.message);
      }
    }
  }

  return res.data as VotoEtapa2Record;
}

export async function resetVotosGrupoEtapa2(params: {
  grupoNumero: number;
  codigoGrupo?: string;
}): Promise<void> {
  const cleanCode = (params.codigoGrupo || '').trim().toUpperCase();
  const grupoLabel = cleanCode || `Grupo ${params.grupoNumero}`;
  const { data: allVotes, error: findErr } = await supabase
    .from('votos_etapa2')
    .select('*');
  if (findErr) throw new Error(findErr.message);

  const idsToDelete = ((allVotes ?? []) as Record<string, unknown>[])
    .filter((r) =>
      matchesGroupScope(
        {
          codigo_grupo: String(r.codigo_grupo ?? ''),
          grupo: String(r.grupo ?? ''),
        },
        cleanCode,
        params.grupoNumero
      )
    )
    .map((r) => r.id)
    .filter((id) => id !== undefined && id !== null);

  if (idsToDelete.length > 0) {
    const { error: delErr } = await supabase
      .from('votos_etapa2')
      .delete()
      .in('id', idsToDelete);
    if (delErr) throw new Error(delErr.message);
  }

  // Clear propuesta_activa on this group's proposals
  const { error: clearByGrupoErr } = await supabase
    .from('propuestas')
    .update({ propuesta_activa: false })
    .eq('grupo', grupoLabel);
  if (clearByGrupoErr) throw new Error(clearByGrupoErr.message);
}

export async function setPropuestaGanadoraToSupabase(params: {
  grupoId?: string | number;
  grupoNumero: number;
  codigoGrupo?: string;
  propuestaId: string | number;
  propuestaTitulo: string;
}): Promise<void> {
  const cleanCode = (params.codigoGrupo || '').trim().toUpperCase();
  const fallbackGrupo = cleanCode || `Grupo ${params.grupoNumero}`;

  // Determine exact grupo string of the winning proposal
  const { data: winRow, error: winLookupErr } = await supabase
    .from('propuestas')
    .select('id, grupo')
    .eq('id', params.propuestaId)
    .single();
  if (winLookupErr) throw new Error(winLookupErr.message);

  const targetGrupo = String(winRow?.grupo ?? '').trim() || fallbackGrupo;

  // 1. Set propuesta_activa = true for the winning proposal
  const { error: setTrueErr } = await supabase
    .from('propuestas')
    .update({ propuesta_activa: true })
    .eq('id', params.propuestaId);
  if (setTrueErr) throw new Error(setTrueErr.message);

  // 2. Set propuesta_activa = false for all other proposals in the same group
  const { error: setFalseErr } = await supabase
    .from('propuestas')
    .update({ propuesta_activa: false })
    .eq('grupo', targetGrupo)
    .neq('id', params.propuestaId);
  if (setFalseErr) throw new Error(setFalseErr.message);

  // Also ensure no other proposal sharing the same codigo_grupo remains TRUE
  if (cleanCode && targetGrupo.toUpperCase() !== cleanCode) {
    await supabase
      .from('propuestas')
      .update({ propuesta_activa: false })
      .eq('codigo_grupo', cleanCode)
      .neq('id', params.propuestaId);
  }

  // Sync winning proposal title to grupos.proyecto_titulo (best-effort)
  if (params.propuestaTitulo.trim()) {
    try {
      await updateGrupoProyecto({
        grupoId: params.grupoId,
        grupoNumero: params.grupoNumero,
        proyecto_titulo: params.propuestaTitulo.trim(),
      });
    } catch {
      // non-blocking
    }
  }
}

export async function fetchActivePropuestaEtapa3FromSupabase(params: {
  grupoNumero: number;
  codigoGrupo?: string;
}): Promise<PropuestaRecord | null> {
  const cleanCode = (params.codigoGrupo || '').trim().toUpperCase();
  const grupoActual = cleanCode || `Grupo ${params.grupoNumero}`;

  const { data, error } = await supabase
    .from('propuestas')
    .select('*')
    .eq('grupo', grupoActual)
    .eq('propuesta_activa', true)
    .limit(1);

  if (error) {
    throw new Error(error.message);
  }

  const row = (data?.[0] as Record<string, unknown> | undefined) ?? undefined;
  if (!row) {
    return null;
  }

  return {
    id: row.id as string | number,
    grupo: String(row.grupo ?? ''),
    nombre_alumno: String(row.nombre_alumno ?? ''),
    codigo_grupo: String(row.codigo_grupo ?? '').trim().toUpperCase(),
    titulo: String(row.titulo ?? ''),
    descripcion: String(row.descripcion ?? ''),
    materiales: String(row.materiales ?? ''),
    costo: String(row.costo ?? ''),
    viabilidad_tecnica: String(row.viabilidad_tecnica ?? ''),
    viabilidad_economica: String(row.viabilidad_economica ?? ''),
    foto_url: row.foto_url ? String(row.foto_url) : undefined,
    fecha: row.fecha ? String(row.fecha) : undefined,
    propuesta_activa: Boolean(row.propuesta_activa),
  };
}

export function normalizeEtapa3Rol(raw: unknown): Etapa3RolName | '' {
  const val = String(raw ?? '').trim().toUpperCase();
  if (val === 'LÍDER' || val === 'LIDER') return 'LÍDER';
  if (val === 'ADMINISTRADOR') return 'ADMINISTRADOR';
  if (val === 'REDACTOR') return 'REDACTOR';
  if (val === 'COMUNICADOR') return 'COMUNICADOR';
  return '';
}

function buildEtapa3SummaryText(
  state: Etapa3StatePayload,
  rolesRows: RolEtapa3Record[]
): string {
  const lines: string[] = [];
  if (state.preguntaEtapa2?.trim()) {
    lines.push(`Pregunta Etapa 2: ${state.preguntaEtapa2.trim()}`);
    lines.push('');
  }
  lines.push('Aportes e hipótesis por rol:');
  for (const roleDef of ETAPA3_ROLES) {
    const entry = state.hipotesisPorRol[roleDef.id];
    const owner =
      entry?.estudiante ||
      rolesRows.find(
        (r) => r.rol_principal === roleDef.id || r.rol_extra === roleDef.id
      )?.estudiante ||
      'Sin asignar';
    const hyp = entry?.hipotesis?.trim() || 'Pendiente';
    lines.push(`- ${roleDef.label} (${owner}): ${hyp}`);
  }
  const votesList = Object.values(state.votosPorEstudiante || {});
  if (votesList.length > 0) {
    lines.push('');
    lines.push(`Votación (${votesList.length} votos):`);
    for (const v of votesList) {
      lines.push(`- ${v.estudiante} votó por ${v.rolElegido}`);
    }
  }
  if (state.ganadoraRol) {
    const winEntry = state.hipotesisPorRol[state.ganadoraRol];
    lines.push('');
    lines.push(
      `Hipótesis ganadora para trabajar: ${state.ganadoraRol}${
        winEntry?.estudiante ? ` (${winEntry.estudiante})` : ''
      } -> ${winEntry?.hipotesis || ''}`
    );
  }
  return lines.join('\n');
}

export async function fetchEtapa3StateFromSupabase(params: {
  grupoId?: string | number;
  grupoNumero: number;
  codigoGrupo?: string;
  rolesRows: RolEtapa3Record[];
}): Promise<Etapa3StatePayload> {
  const cleanCode = (params.codigoGrupo || '').trim().toUpperCase();
  const { data: stage3Rows } = await supabase
    .from('etapas')
    .select('*')
    .eq('etapa_numero', 3);

  const matching = ((stage3Rows ?? []) as Record<string, unknown>[]).find((r) => {
    const rowCode = String(r.codigo_grupo ?? '').trim().toUpperCase();
    if (cleanCode) {
      if (rowCode) return rowCode === cleanCode;
      if (params.grupoId !== undefined) {
        return String(r.grupo_id) === String(params.grupoId);
      }
      return false;
    }
    return !rowCode && Number(r.grupo_numero) === params.grupoNumero;
  });

  let state: Etapa3StatePayload = {
    preguntaEtapa2: '',
    hipotesisPorRol: {},
    votosPorEstudiante: {},
    ganadoraRol: '',
    enviadoProfe: false,
  };

  if (matching) {
    const rawChat = parseArrayField<Record<string, unknown>>(matching.chat_historial);
    const stateItem = rawChat.find((item) => item && item.rol === 'etapa3_state');
    if (stateItem && stateItem.payload && typeof stateItem.payload === 'object') {
      const p = stateItem.payload as Partial<Etapa3StatePayload>;
      state = {
        preguntaEtapa2: typeof p.preguntaEtapa2 === 'string' ? p.preguntaEtapa2 : '',
        hipotesisPorRol: p.hipotesisPorRol ? { ...p.hipotesisPorRol } : {},
        votosPorEstudiante: p.votosPorEstudiante ? { ...p.votosPorEstudiante } : {},
        ganadoraRol: normalizeEtapa3Rol(p.ganadoraRol),
        enviadoProfe: Boolean(p.enviadoProfe ?? matching.completada),
        enviadoPor: p.enviadoPor,
        enviadoFecha: p.enviadoFecha,
      };
    } else if (matching.completada) {
      state.enviadoProfe = true;
    }
  }

  // Merge any columns stored directly on roles_etapa3 rows
  for (const r of params.rolesRows) {
    if (r.rol_principal && r.hipotesis_principal?.trim()) {
      const existing = state.hipotesisPorRol[r.rol_principal];
      if (!existing || !existing.hipotesis?.trim()) {
        state.hipotesisPorRol[r.rol_principal] = {
          rol: r.rol_principal,
          estudiante: r.estudiante,
          hipotesis: r.hipotesis_principal.trim(),
          esSupernumerario: false,
          updatedAt: r.updated_at,
        };
      }
    }
    if (r.rol_extra && r.hipotesis_extra?.trim()) {
      const existing = state.hipotesisPorRol[r.rol_extra];
      if (!existing || !existing.hipotesis?.trim()) {
        state.hipotesisPorRol[r.rol_extra] = {
          rol: r.rol_extra,
          estudiante: r.estudiante,
          hipotesis: r.hipotesis_extra.trim(),
          esSupernumerario: true,
          updatedAt: r.updated_at,
        };
      }
    }
    if (r.voto_rol) {
      const votedRol = normalizeEtapa3Rol(r.voto_rol);
      const key = r.estudiante.trim().toLowerCase();
      if (votedRol && key && !state.votosPorEstudiante[key]) {
        state.votosPorEstudiante[key] = {
          estudiante: r.estudiante,
          rolElegido: votedRol,
          updatedAt: r.updated_at,
        };
      }
    }
    if (r.enviado_profe) {
      state.enviadoProfe = true;
    }
  }

  return state;
}

export function resolveEtapa3VotingState(
  state: Etapa3StatePayload,
  rolesRows: RolEtapa3Record[]
): {
  voteCounts: Record<Etapa3RolName, number>;
  votes: Etapa3VoteEntry[];
  activeMembersCount: number;
  allVoted: boolean;
  winnerRol: Etapa3RolName | '';
  isTie: boolean;
  tiedRoles: Etapa3RolName[];
} {
  const voteCounts: Record<Etapa3RolName, number> = {
    LÍDER: 0,
    ADMINISTRADOR: 0,
    REDACTOR: 0,
    COMUNICADOR: 0,
  };

  const votes = Object.values(state.votosPorEstudiante || {});
  for (const v of votes) {
    if (v.rolElegido && voteCounts[v.rolElegido] !== undefined) {
      voteCounts[v.rolElegido] += 1;
    }
  }

  const distinctMembers = new Set(
    rolesRows.map((r) => r.estudiante.trim().toLowerCase()).filter(Boolean)
  );
  const activeMembersCount = Math.max(1, Math.min(4, distinctMembers.size || 4));
  const coveredRoles = new Set<Etapa3RolName>();
  for (const r of rolesRows) {
    if (r.rol_principal) coveredRoles.add(r.rol_principal);
    if (r.rol_extra) coveredRoles.add(r.rol_extra);
  }
  const allRolesAssignedOr4 = coveredRoles.size >= 4 || distinctMembers.size >= 4;
  const allVoted =
    votes.length > 0 &&
    votes.length >= activeMembersCount &&
    (allRolesAssignedOr4 || votes.length >= 4);

  let maxVotes = 0;
  for (const roleDef of ETAPA3_ROLES) {
    if (voteCounts[roleDef.id] > maxVotes) {
      maxVotes = voteCounts[roleDef.id];
    }
  }

  const leaders =
    maxVotes > 0
      ? ETAPA3_ROLES.map((r) => r.id).filter((id) => voteCounts[id] === maxVotes)
      : [];

  const isTie = leaders.length > 1;
  const winnerRol: Etapa3RolName | '' =
    !isTie && leaders.length === 1 ? leaders[0] : '';

  return {
    voteCounts,
    votes,
    activeMembersCount,
    allVoted,
    winnerRol,
    isTie,
    tiedRoles: isTie ? leaders : [],
  };
}

export async function saveRolEtapa3ToSupabase(params: {
  grupoNumero: number;
  codigoGrupo?: string;
  estudiante: string;
  rolPrincipal?: Etapa3RolName;
  rolExtra?: Etapa3RolName | '';
  esSupernumerario?: boolean;
}): Promise<RolEtapa3Record> {
  const cleanCode = (params.codigoGrupo || '').trim().toUpperCase();
  const grupoLabel = cleanCode || `Grupo ${params.grupoNumero}`;
  const cleanStudent = params.estudiante.trim();

  if (cleanStudent.length < 2) {
    throw new Error('Escribe tu nombre antes de elegir un rol.');
  }

  const { data: allRows, error: findErr } = await supabase
    .from('roles_etapa3')
    .select('*');
  if (findErr) throw new Error(findErr.message);

  const groupRows = ((allRows ?? []) as Record<string, unknown>[])
    .filter((r) =>
      matchesGroupScope(
        {
          codigo_grupo: String(r.codigo_grupo ?? ''),
          grupo: String(r.grupo ?? ''),
        },
        cleanCode,
        params.grupoNumero
      )
    )
    .map((r) => ({
      id: r.id as string | number,
      estudiante: String(r.estudiante ?? '').trim(),
      rol_principal: normalizeEtapa3Rol(r.rol_principal),
      rol_extra: normalizeEtapa3Rol(r.rol_extra),
      es_supernumerario: Boolean(r.es_supernumerario),
    }));

  const myExisting = groupRows.find(
    (r) => r.estudiante.toLowerCase() === cleanStudent.toLowerCase()
  );

  const nextPrincipal = params.rolPrincipal ?? myExisting?.rol_principal ?? '';
  if (!nextPrincipal) {
    throw new Error('Primero elige tu rol principal.');
  }

  // Check if rolPrincipal is occupied by another student
  if (params.rolPrincipal) {
    const occupier = groupRows.find(
      (r) =>
        r.estudiante.toLowerCase() !== cleanStudent.toLowerCase() &&
        (r.rol_principal === params.rolPrincipal || r.rol_extra === params.rolPrincipal)
    );
    if (occupier) {
      throw new Error(`Ya ocupado por ${occupier.estudiante}`);
    }
  }

  let nextExtra: Etapa3RolName | '' = myExisting?.rol_extra ?? '';
  let nextSupernumerario = Boolean(myExisting?.es_supernumerario);

  if (params.esSupernumerario !== undefined) {
    nextSupernumerario = params.esSupernumerario;
  }

  if (params.rolExtra !== undefined) {
    if (params.rolExtra && params.rolExtra === nextPrincipal) {
      throw new Error('Tu 2.º rol (Supernumerario) debe ser distinto a tu rol principal.');
    }
    if (params.rolExtra) {
      const occupierExtra = groupRows.find(
        (r) =>
          r.estudiante.toLowerCase() !== cleanStudent.toLowerCase() &&
          (r.rol_principal === params.rolExtra || r.rol_extra === params.rolExtra)
      );
      if (occupierExtra) {
        throw new Error(`Ya ocupado por ${occupierExtra.estudiante}`);
      }
      nextExtra = params.rolExtra;
      nextSupernumerario = true;
    } else {
      nextExtra = '';
      nextSupernumerario = false;
    }
  }

  const minimalPayload: Record<string, unknown> = {
    grupo: grupoLabel,
    estudiante: cleanStudent,
    rol_principal: nextPrincipal,
    rol_extra: nextExtra,
    es_supernumerario: nextSupernumerario,
  };

  const extendedPayload: Record<string, unknown> = {
    ...minimalPayload,
    codigo_grupo: cleanCode,
    updated_at: new Date().toISOString(),
  };

  const execWrite = (payload: Record<string, unknown>) =>
    myExisting?.id
      ? supabase
          .from('roles_etapa3')
          .update(payload)
          .eq('id', myExisting.id)
          .select()
          .single()
      : supabase.from('roles_etapa3').insert(payload).select().single();

  let res = await execWrite(extendedPayload);
  if (
    res.error &&
    (res.error.code === 'PGRST204' ||
      res.error.message.toLowerCase().includes('column'))
  ) {
    res = await execWrite(minimalPayload);
  }
  if (res.error) throw new Error(res.error.message);
  return res.data as RolEtapa3Record;
}

export async function persistEtapa3WorkspaceState(params: {
  grupoId?: string | number;
  grupoNumero: number;
  codigoGrupo?: string;
  stage3Record?: EtapaRecord;
  rolesRows: RolEtapa3Record[];
  nextState: Etapa3StatePayload;
  actorName: string;
  markCompleted?: boolean;
}): Promise<void> {
  const summary = buildEtapa3SummaryText(params.nextState, params.rolesRows);
  await saveEtapaToSupabase({
    grupoId: params.grupoId,
    grupoNumero: params.grupoNumero,
    codigoGrupo: params.codigoGrupo,
    alumnoNombre: params.actorName,
    etapaNumero: 3,
    titulo: STAGES.find((s) => s.numero === 3)?.titulo ?? 'Hipótesis',
    contenido: summary,
    foto_url: params.stage3Record?.foto_url || '',
    actividades_completadas: params.stage3Record?.actividades_completadas || [],
    completada:
      params.markCompleted !== undefined
        ? params.markCompleted
        : Boolean(params.stage3Record?.completada || params.nextState.enviadoProfe),
    chat_historial: params.stage3Record?.chat_historial || [],
    comentarios: params.stage3Record?.comentarios || [],
    ultimo_editor: params.actorName,
    etapa3State: params.nextState,
  });
}

export async function saveHipotesisEtapa3ToSupabase(params: {
  grupoId?: string | number;
  grupoNumero: number;
  codigoGrupo?: string;
  estudiante: string;
  rol: Etapa3RolName;
  esSupernumerario: boolean;
  hipotesis: string;
  preguntaEtapa2: string;
  currentState: Etapa3StatePayload;
  stage3Record?: EtapaRecord;
  rolesRows: RolEtapa3Record[];
}): Promise<Etapa3StatePayload> {
  const cleanHyp = params.hipotesis.trim();
  if (!cleanHyp) {
    throw new Error('Escribe tu hipótesis antes de guardar.');
  }

  const nextEntry: Etapa3HypothesisEntry = {
    rol: params.rol,
    estudiante: params.estudiante.trim(),
    hipotesis: cleanHyp,
    esSupernumerario: params.esSupernumerario,
    updatedAt: new Date().toISOString(),
  };

  const nextState: Etapa3StatePayload = {
    ...params.currentState,
    preguntaEtapa2: params.preguntaEtapa2.trim() || params.currentState.preguntaEtapa2 || '',
    hipotesisPorRol: {
      ...params.currentState.hipotesisPorRol,
      [params.rol]: nextEntry,
    },
  };

  // Best-effort direct column update in roles_etapa3
  const myRow = params.rolesRows.find(
    (r) => r.estudiante.trim().toLowerCase() === params.estudiante.trim().toLowerCase()
  );
  if (myRow?.id) {
    const colField =
      myRow.rol_extra === params.rol ? 'hipotesis_extra' : 'hipotesis_principal';
    await supabase
      .from('roles_etapa3')
      .update({ [colField]: cleanHyp, updated_at: new Date().toISOString() })
      .eq('id', myRow.id);
  }

  await persistEtapa3WorkspaceState({
    grupoId: params.grupoId,
    grupoNumero: params.grupoNumero,
    codigoGrupo: params.codigoGrupo,
    stage3Record: params.stage3Record,
    rolesRows: params.rolesRows,
    nextState,
    actorName: params.estudiante,
  });

  return nextState;
}

export async function castVotoEtapa3ToSupabase(params: {
  grupoId?: string | number;
  grupoNumero: number;
  codigoGrupo?: string;
  estudiante: string;
  rolElegido: Etapa3RolName;
  currentState: Etapa3StatePayload;
  stage3Record?: EtapaRecord;
  rolesRows: RolEtapa3Record[];
}): Promise<Etapa3StatePayload> {
  const key = params.estudiante.trim().toLowerCase();
  if (!key) {
    throw new Error('Identifícate con tu nombre y rol antes de votar.');
  }

  const nextVotos: Record<string, Etapa3VoteEntry> = {
    ...params.currentState.votosPorEstudiante,
    [key]: {
      estudiante: params.estudiante.trim(),
      rolElegido: params.rolElegido,
      updatedAt: new Date().toISOString(),
    },
  };

  const tempState: Etapa3StatePayload = {
    ...params.currentState,
    votosPorEstudiante: nextVotos,
  };
  const resolved = resolveEtapa3VotingState(tempState, params.rolesRows);
  const nextState: Etapa3StatePayload = {
    ...tempState,
    ganadoraRol: resolved.winnerRol || '',
  };

  const myRow = params.rolesRows.find(
    (r) => r.estudiante.trim().toLowerCase() === key
  );
  if (myRow?.id) {
    await supabase
      .from('roles_etapa3')
      .update({ voto_rol: params.rolElegido, updated_at: new Date().toISOString() })
      .eq('id', myRow.id);
  }

  await persistEtapa3WorkspaceState({
    grupoId: params.grupoId,
    grupoNumero: params.grupoNumero,
    codigoGrupo: params.codigoGrupo,
    stage3Record: params.stage3Record,
    rolesRows: params.rolesRows,
    nextState,
    actorName: params.estudiante,
  });

  return nextState;
}

export async function resetVotosEtapa3ToSupabase(params: {
  grupoId?: string | number;
  grupoNumero: number;
  codigoGrupo?: string;
  actorName: string;
  currentState: Etapa3StatePayload;
  stage3Record?: EtapaRecord;
  rolesRows: RolEtapa3Record[];
}): Promise<Etapa3StatePayload> {
  const roleIds = params.rolesRows
    .map((r) => r.id)
    .filter((id): id is string | number => id !== undefined && id !== null);

  if (roleIds.length > 0) {
    await supabase
      .from('roles_etapa3')
      .update({ voto_rol: '', updated_at: new Date().toISOString() })
      .in('id', roleIds);
  }

  const nextState: Etapa3StatePayload = {
    ...params.currentState,
    votosPorEstudiante: {},
    ganadoraRol: '',
  };

  await persistEtapa3WorkspaceState({
    grupoId: params.grupoId,
    grupoNumero: params.grupoNumero,
    codigoGrupo: params.codigoGrupo,
    stage3Record: params.stage3Record,
    rolesRows: params.rolesRows,
    nextState,
    actorName: params.actorName,
  });

  return nextState;
}

export async function sendEtapa3ToProfeToSupabase(params: {
  grupoId?: string | number;
  grupoNumero: number;
  codigoGrupo?: string;
  estudiante: string;
  currentState: Etapa3StatePayload;
  stage3Record?: EtapaRecord;
  rolesRows: RolEtapa3Record[];
}): Promise<Etapa3StatePayload> {
  const cleanStudent = params.estudiante.trim().toLowerCase();
  const myRole = params.rolesRows.find(
    (r) => r.estudiante.trim().toLowerCase() === cleanStudent
  );
  const isLeader =
    myRole?.rol_principal === 'LÍDER' || myRole?.rol_extra === 'LÍDER';
  if (!isLeader) {
    throw new Error('Solo el estudiante con rol LÍDER puede enviar la Etapa 3 al profe.');
  }

  const resolved = resolveEtapa3VotingState(params.currentState, params.rolesRows);
  if (!resolved.allVoted) {
    throw new Error('Deben votar todos los integrantes antes de enviar al profe.');
  }
  if (resolved.isTie || !resolved.winnerRol) {
    throw new Error('Hay empate en la votación. Desempaten antes de enviar al profe.');
  }

  const nextState: Etapa3StatePayload = {
    ...params.currentState,
    ganadoraRol: resolved.winnerRol,
    enviadoProfe: true,
    enviadoPor: params.estudiante.trim(),
    enviadoFecha: new Date().toISOString(),
  };

  if (myRole?.id) {
    await supabase
      .from('roles_etapa3')
      .update({ enviado_profe: true, updated_at: new Date().toISOString() })
      .eq('id', myRole.id);
  }

  await persistEtapa3WorkspaceState({
    grupoId: params.grupoId,
    grupoNumero: params.grupoNumero,
    codigoGrupo: params.codigoGrupo,
    stage3Record: params.stage3Record,
    rolesRows: params.rolesRows,
    nextState,
    actorName: params.estudiante,
    markCompleted: true,
  });

  return nextState;
}
