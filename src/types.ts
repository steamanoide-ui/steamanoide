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

export interface PropuestaRecord {
  id: string | number;
  grupo: string;
  nombre_alumno: string;
  codigo_grupo: string;
  titulo: string;
  descripcion: string;
  materiales: string;
  costo: string;
  viabilidad_tecnica: string;
  viabilidad_economica: string;
  foto_url?: string;
  propuesta_activa?: boolean;
  fecha?: string;
}

export interface VotoEtapa2Record {
  id?: string | number;
  grupo: string;
  codigo_grupo?: string;
  quien_vota: string;
  propuesta_elegida: string;
  created_at?: string;
}

export type Etapa3RolName = 'LÍDER' | 'ADMINISTRADOR' | 'REDACTOR' | 'COMUNICADOR';

export interface RolEtapa3Record {
  id?: string | number;
  grupo: string;
  codigo_grupo?: string;
  estudiante: string;
  rol_principal: Etapa3RolName | '';
  rol_extra?: Etapa3RolName | '';
  es_supernumerario: boolean;
  hipotesis_principal?: string;
  hipotesis_extra?: string;
  voto_rol?: string;
  enviado_profe?: boolean;
  updated_at?: string;
}

export interface Etapa3HypothesisEntry {
  rol: Etapa3RolName;
  estudiante: string;
  hipotesis: string;
  esSupernumerario?: boolean;
  updatedAt?: string;
}

export interface Etapa3VoteEntry {
  estudiante: string;
  rolElegido: Etapa3RolName;
  updatedAt?: string;
}

export interface Etapa3StatePayload {
  preguntaEtapa2?: string;
  hipotesisPorRol: Partial<Record<Etapa3RolName, Etapa3HypothesisEntry>>;
  votosPorEstudiante: Record<string, Etapa3VoteEntry>;
  ganadoraRol?: Etapa3RolName | '';
  enviadoProfe?: boolean;
  enviadoPor?: string;
  enviadoFecha?: string;
}

export interface SupabaseStatus {
  connected: boolean;
  permissionDenied: boolean;
  needsMigration?: boolean;
  errorMessage?: string;
  missingTables: string[];
  etapa2MissingTables?: string[];
  etapa3MissingTables?: string[];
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
