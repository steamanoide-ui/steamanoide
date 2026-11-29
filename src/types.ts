export type UserRole = 'student' | 'teacher';

export interface SessionUser {
  role: UserRole;
  rol?: 'alumno' | 'docente';
  nombre: string;
  documento?: string;
  grupoNumero?: number;
  grupoId?: string | number;
  codigoGrupo?: string;
  grado?: string;
  alumnoId?: string | number;
}

export interface GrupoRecord {
  id: string | number;
  numero: number;
  nombre: string;
  color: string;
  grado?: string;
  codigo_grupo?: string;
  proyecto_titulo?: string | null;
  descripcion?: string | null;
  created_at?: string;
}

export interface AlumnoRecord {
  id: string | number;
  nombre: string;
  documento?: string | null;
  grado?: string | null;
  correo?: string | null;
  grupo_id?: string | number | null;
  grupo_numero: number;
  codigo?: string | null;
  rol?: string | null;
  created_at?: string;
}

export interface ChatMensaje {
  id: string;
  rol: 'student' | 'mentor';
  mensaje: string;
  alumno_nombre: string;
  created_at: string;
}

export interface EtapaComentario {
  id: string;
  autor: string;
  rol: 'student' | 'teacher';
  texto: string;
  created_at: string;
}

export interface EtapaRecord {
  id?: string | number;
  grupo_id?: string | number | null;
  grupo_numero: number;
  codigo_grupo?: string;
  alumno_nombre?: string;
  etapa_numero: number;
  titulo?: string | null;
  contenido: string;
  foto_url?: string | null;
  actividades_completadas?: string[];
  completada: boolean;
  chat_historial?: ChatMensaje[];
  comentarios?: EtapaComentario[];
  ultimo_editor?: string | null;
  creado_por?: string | null;
  updated_at?: string;
}

export interface EvaluacionRecord {
  id?: string | number;
  grupo_id?: string | number | null;
  grupo_numero: number;
  codigo_grupo?: string;
  etapa_numero?: number | null;
  criterio_problema: number;
  criterio_mapa: number;
  criterio_solucion: number;
  criterio_prototipo: number;
  criterio_expo: number;
  promedio?: number;
  notas: string;
  evaluador?: string | null;
  updated_at?: string;
}

export interface SupabaseStatus {
  connected: boolean;
  permissionDenied: boolean;
  needsMigration?: boolean;
  errorMessage?: string;
  missingTables: string[];
}

export interface GroupTheme {
  numero: number;
  nombreDefault: string;
  colorName: string;
  hex: string;
  hexDark: string;
  softBg: string;
  softBorder: string;
  textAccent: string;
  badgeBg: string;
  ringClass: string;
}

export interface StageDefinition {
  numero: number;
  titulo: string;
  nombreCompleto: string;
  explicacionCorta: string;
  promptEscritura: string;
  actividades: { id: string; label: string }[];
  preguntasGuia: string[];
}
