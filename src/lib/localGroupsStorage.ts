import { getGroupTheme } from '../constants/steamConfig';
import type { AlumnoRecord, GrupoRecord } from '../types';

const GROUPS_KEY = 'steamanoide_local_groups_v1';
const ALUMNOS_KEY = 'steamanoide_local_alumnos_v1';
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

export function getLocalGroups(): GrupoRecord[] {
  try {
    const raw = localStorage.getItem(GROUPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GrupoRecord[]) : [];
  } catch {
    return [];
  }
}

export function getLocalAlumnos(): AlumnoRecord[] {
  try {
    const raw = localStorage.getItem(ALUMNOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AlumnoRecord[]) : [];
  } catch {
    return [];
  }
}

function saveLocalGroups(groups: GrupoRecord[]) {
  try {
    localStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
  } catch {
    // ignore storage quota errors
  }
}

function saveLocalAlumnos(alumnos: AlumnoRecord[]) {
  try {
    localStorage.setItem(ALUMNOS_KEY, JSON.stringify(alumnos));
  } catch {
    // ignore storage quota errors
  }
}

export function createLocalGroup(params: {
  nombre: string;
  grado: string;
  grupoNumero: number;
}): { grupo: GrupoRecord; alumno: AlumnoRecord } {
  const cleanName = params.nombre.trim();
  if (cleanName.length < 2 || cleanName.length > 80) {
    throw new Error('Escribe tu nombre completo (mínimo 2 caracteres).');
  }

  const cleanGrado = params.grado.trim().toUpperCase().replace(/\s+/g, '_');
  if (!/^[A-Z0-9_-]{2,15}$/.test(cleanGrado)) {
    throw new Error('Escribe tu grado válido (ejemplo: 10_5 o 9_2).');
  }

  const groupNum = Number(params.grupoNumero);
  if (!Number.isInteger(groupNum) || groupNum < 1 || groupNum > 9) {
    throw new Error('Selecciona un grupo válido del 1 al 9.');
  }

  const groups = getLocalGroups();
  const prefix = `${cleanGrado}-G${groupNum}-`;
  const duplicate = groups.find(
    (g) =>
      (g.codigo_grupo || '').toUpperCase().startsWith(prefix) ||
      ((g.grado || '').toUpperCase() === cleanGrado && g.numero === groupNum)
  );

  if (duplicate) {
    throw new Error(
      `No se puede duplicar: ya existe el grupo G${groupNum} en ${cleanGrado}. Código: ${duplicate.codigo_grupo}`
    );
  }

  const codigoGrupo = `${cleanGrado}-G${groupNum}-${generateRandom4()}`;
  const theme = getGroupTheme(groupNum);

  const newGroup: GrupoRecord = {
    id: `local-${codigoGrupo}`,
    numero: groupNum,
    nombre: `Grupo ${groupNum} · ${cleanGrado}`,
    color: theme.hex,
    grado: cleanGrado,
    codigo_grupo: codigoGrupo,
    proyecto_titulo: '',
    descripcion: `Grado ${cleanGrado} · Código ${codigoGrupo}`,
    created_at: new Date().toISOString(),
  };

  const newAlumno: AlumnoRecord = {
    id: `local-al-${Date.now()}`,
    nombre: cleanName,
    grupo_id: newGroup.id,
    grupo_numero: groupNum,
    codigo: codigoGrupo,
    created_at: new Date().toISOString(),
  };

  saveLocalGroups([...groups, newGroup]);
  saveLocalAlumnos([...getLocalAlumnos(), newAlumno]);

  return { grupo: newGroup, alumno: newAlumno };
}

export function joinLocalGroupByCode(params: {
  nombre: string;
  codigoGrupo: string;
}): { grupo: GrupoRecord; alumno: AlumnoRecord } {
  const cleanName = params.nombre.trim();
  if (cleanName.length < 2 || cleanName.length > 80) {
    throw new Error('Escribe tu nombre completo (mínimo 2 caracteres).');
  }

  const cleanCode = params.codigoGrupo.trim().toUpperCase();
  const groups = getLocalGroups();
  const matched = groups.find(
    (g) => (g.codigo_grupo || '').trim().toUpperCase() === cleanCode
  );

  if (!matched) {
    throw new Error('Código no encontrado, verifica o crea un grupo nuevo');
  }

  const alumnos = getLocalAlumnos();
  const existingAlumno = alumnos.find(
    (a) =>
      (a.codigo || '').trim().toUpperCase() === cleanCode &&
      a.nombre.trim().toLowerCase() === cleanName.toLowerCase()
  );

  if (existingAlumno) {
    return { grupo: matched, alumno: existingAlumno };
  }

  const newAlumno: AlumnoRecord = {
    id: `local-al-${Date.now()}`,
    nombre: cleanName,
    grupo_id: matched.id,
    grupo_numero: matched.numero,
    codigo: cleanCode,
    created_at: new Date().toISOString(),
  };

  saveLocalAlumnos([...alumnos, newAlumno]);

  return { grupo: matched, alumno: newAlumno };
}
