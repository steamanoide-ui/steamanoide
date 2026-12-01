import {
  CLASS_ACCESS_CODE,
  ETAPA3_ROLES,
  GRADE_OPTIONS,
  GROUP_THEMES,
  MAX_STUDENTS_PER_GROUP,
  RUBRIC_CRITERIA,
  STAGES,
} from '../constants/steamConfig';
import type { WorkspaceData } from './supabaseService';
import type {
  AlumnoRecord,
  ChatMensaje,
  EtapaComentario,
  EtapaRecord,
  EvaluacionRecord,
  GrupoRecord,
  PropuestaRecord,
  RolEtapa3Record,
  SessionUser,
  VotoEtapa2Record,
} from '../types';

export type BackupScreen = 'workspace' | 'groups' | 'teacher';

export interface SteamanoideCompleteBackup {
  app: 'STEAMANOIDE';
  version: string;
  createdAt: string;
  fecha: string;
  usuarios: {
    alumnos: AlumnoRecord[];
    session: SessionUser | null;
    pendingSession: SessionUser | null;
  };
  roles: {
    rolesEtapa3: RolEtapa3Record[];
    rolesUsuarios: Array<{
      id: string | number;
      nombre: string;
      documento: string;
      grado: string;
      rol: string;
      grupo_numero: number;
      codigo: string;
    }>;
  };
  panelDelProfe: {
    grupos: GrupoRecord[];
    evaluaciones: EvaluacionRecord[];
    rubricas: EvaluacionRecord[];
    propuestas: PropuestaRecord[];
    votosEtapa2: VotoEtapa2Record[];
    rolesEtapa3: RolEtapa3Record[];
    etapas: EtapaRecord[];
  };
  panelDelEstudiante: {
    session: SessionUser | null;
    screen: BackupScreen;
    selectedGroupId?: string | number;
    selectedGroupNumero: number;
    selectedGroupCode?: string;
    etapas: EtapaRecord[];
    propuestas: PropuestaRecord[];
    votosEtapa2: VotoEtapa2Record[];
    rolesEtapa3: RolEtapa3Record[];
  };
  todosLosProyectos: {
    grupos: GrupoRecord[];
    propuestas: PropuestaRecord[];
    votosEtapa2: VotoEtapa2Record[];
    rolesEtapa3: RolEtapa3Record[];
  };
  etapas: {
    etapa1: EtapaRecord[];
    etapa2: EtapaRecord[];
    etapa3: EtapaRecord[];
    etapa4: EtapaRecord[];
    etapa5: EtapaRecord[];
    etapa6: EtapaRecord[];
    etapa7: EtapaRecord[];
    todas: EtapaRecord[];
  };
  rubricas: {
    criterios: typeof RUBRIC_CRITERIA;
    evaluaciones: EvaluacionRecord[];
  };
  comentarios: Array<
    EtapaComentario & {
      grupo_numero: number;
      codigo_grupo: string;
      etapa_numero: number;
    }
  >;
  fotosYArchivos: Array<{
    origen: 'etapa' | 'propuesta';
    grupo_numero?: number;
    codigo_grupo: string;
    etapa_numero?: number;
    titulo?: string;
    autor?: string;
    url: string;
  }>;
  asesorEtapa5Chats: Record<string, ChatMensaje[]>;
  configuracion: {
    CLASS_ACCESS_CODE: string;
    GRADE_OPTIONS: readonly string[];
    MAX_STUDENTS_PER_GROUP: number;
    GROUP_THEMES: typeof GROUP_THEMES;
    STAGES: typeof STAGES;
    ETAPA3_ROLES: typeof ETAPA3_ROLES;
    RUBRIC_CRITERIA: typeof RUBRIC_CRITERIA;
  };
  localStorageSnapshot: Record<string, string>;
  workspaceRaw: WorkspaceData;
}

export interface BackupRestorePayload {
  workspace: WorkspaceData;
  session: SessionUser | null;
  pendingSession: SessionUser | null;
  screen: BackupScreen;
  selectedGroupId?: string | number;
  selectedGroupNumero: number;
  selectedGroupCode?: string;
  summary: {
    fecha: string;
    gruposCount: number;
    alumnosCount: number;
    etapasCount: number;
    propuestasCount: number;
    evaluacionesCount: number;
  };
}

function getLocalDateYYYYMMDD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function collectLocalStorageSnapshot(): {
  snapshot: Record<string, string>;
  asesorEtapa5Chats: Record<string, ChatMensaje[]>;
} {
  const snapshot: Record<string, string> = {};
  const asesorEtapa5Chats: Record<string, ChatMensaje[]> = {};

  if (typeof window === 'undefined' || !window.localStorage) {
    return { snapshot, asesorEtapa5Chats };
  }

  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i);
    if (!key) continue;
    const val = window.localStorage.getItem(key);
    if (val === null) continue;
    if (key.startsWith('steamanoide_')) {
      snapshot[key] = val;
    }
    if (key.startsWith('steamanoide_etapa5_asesor_')) {
      try {
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed)) {
          asesorEtapa5Chats[key] = parsed as ChatMensaje[];
        }
      } catch {
        // ignore malformed entry
      }
    }
  }

  return { snapshot, asesorEtapa5Chats };
}

export function buildCompleteBackup(params: {
  workspace: WorkspaceData;
  session: SessionUser | null;
  pendingSession: SessionUser | null;
  screen: BackupScreen;
  selectedGroupId?: string | number;
  selectedGroupNumero: number;
  selectedGroupCode?: string;
}): SteamanoideCompleteBackup {
  const { workspace, session, pendingSession, screen, selectedGroupId, selectedGroupNumero, selectedGroupCode } = params;
  const fecha = getLocalDateYYYYMMDD();
  const { snapshot, asesorEtapa5Chats } = collectLocalStorageSnapshot();

  const etapaByNum = (num: number) =>
    workspace.etapas.filter((e) => Number(e.etapa_numero) === num);

  const comentarios: SteamanoideCompleteBackup['comentarios'] = [];
  for (const et of workspace.etapas) {
    for (const c of et.comentarios ?? []) {
      comentarios.push({
        ...c,
        grupo_numero: et.grupo_numero,
        codigo_grupo: et.codigo_grupo || '',
        etapa_numero: et.etapa_numero,
      });
    }
  }

  const fotosYArchivos: SteamanoideCompleteBackup['fotosYArchivos'] = [];
  for (const et of workspace.etapas) {
    if (et.foto_url && et.foto_url.trim()) {
      fotosYArchivos.push({
        origen: 'etapa',
        grupo_numero: et.grupo_numero,
        codigo_grupo: et.codigo_grupo || '',
        etapa_numero: et.etapa_numero,
        titulo: et.titulo || `Etapa ${et.etapa_numero}`,
        autor: et.alumno_nombre || et.ultimo_editor || et.creado_por || '',
        url: et.foto_url,
      });
    }
  }
  for (const prop of workspace.propuestas) {
    if (prop.foto_url && prop.foto_url.trim()) {
      fotosYArchivos.push({
        origen: 'propuesta',
        codigo_grupo: prop.codigo_grupo || prop.grupo || '',
        titulo: prop.titulo,
        autor: prop.nombre_alumno,
        url: prop.foto_url,
      });
    }
  }

  return {
    app: 'STEAMANOIDE',
    version: '1.0',
    createdAt: new Date().toISOString(),
    fecha,
    usuarios: {
      alumnos: workspace.alumnos,
      session,
      pendingSession,
    },
    roles: {
      rolesEtapa3: workspace.rolesEtapa3,
      rolesUsuarios: workspace.alumnos.map((a) => ({
        id: a.id,
        nombre: a.nombre,
        documento: a.documento || '',
        grado: a.grado || '',
        rol: a.rol || 'alumno',
        grupo_numero: a.grupo_numero,
        codigo: a.codigo || '',
      })),
    },
    panelDelProfe: {
      grupos: workspace.grupos,
      evaluaciones: workspace.evaluaciones,
      rubricas: workspace.evaluaciones,
      propuestas: workspace.propuestas,
      votosEtapa2: workspace.votosEtapa2,
      rolesEtapa3: workspace.rolesEtapa3,
      etapas: workspace.etapas,
    },
    panelDelEstudiante: {
      session,
      screen,
      selectedGroupId,
      selectedGroupNumero,
      selectedGroupCode,
      etapas: workspace.etapas,
      propuestas: workspace.propuestas,
      votosEtapa2: workspace.votosEtapa2,
      rolesEtapa3: workspace.rolesEtapa3,
    },
    todosLosProyectos: {
      grupos: workspace.grupos,
      propuestas: workspace.propuestas,
      votosEtapa2: workspace.votosEtapa2,
      rolesEtapa3: workspace.rolesEtapa3,
    },
    etapas: {
      etapa1: etapaByNum(1),
      etapa2: etapaByNum(2),
      etapa3: etapaByNum(3),
      etapa4: etapaByNum(4),
      etapa5: etapaByNum(5),
      etapa6: etapaByNum(6),
      etapa7: etapaByNum(7),
      todas: workspace.etapas,
    },
    rubricas: {
      criterios: RUBRIC_CRITERIA,
      evaluaciones: workspace.evaluaciones,
    },
    comentarios,
    fotosYArchivos,
    asesorEtapa5Chats,
    configuracion: {
      CLASS_ACCESS_CODE,
      GRADE_OPTIONS,
      MAX_STUDENTS_PER_GROUP,
      GROUP_THEMES,
      STAGES,
      ETAPA3_ROLES,
      RUBRIC_CRITERIA,
    },
    localStorageSnapshot: snapshot,
    workspaceRaw: workspace,
  };
}

export function downloadCompleteBackup(params: {
  workspace: WorkspaceData;
  session: SessionUser | null;
  pendingSession: SessionUser | null;
  screen: BackupScreen;
  selectedGroupId?: string | number;
  selectedGroupNumero: number;
  selectedGroupCode?: string;
}): string {
  const backup = buildCompleteBackup(params);
  const fileName = `STEAMANOIDE-RESPALDO-COMPLETO-${backup.fecha}.json`;
  const jsonText = JSON.stringify(backup, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}

export async function parseAndRestoreBackupFile(
  file: File
): Promise<BackupRestorePayload> {
  const rawText = await file.text();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error('El archivo seleccionado no es un respaldo JSON válido.');
  }

  if (!parsed || typeof parsed !== 'object' || parsed.app !== 'STEAMANOIDE') {
    throw new Error('Este archivo no corresponde a una copia de respaldo de STEAMANOIDE.');
  }

  const rawWorkspace = parsed.workspaceRaw as Partial<WorkspaceData> | undefined;
  const panelProfe = parsed.panelDelProfe as Partial<SteamanoideCompleteBackup['panelDelProfe']> | undefined;
  const panelEst = parsed.panelDelEstudiante as Partial<SteamanoideCompleteBackup['panelDelEstudiante']> | undefined;
  const etapasObj = parsed.etapas as Partial<SteamanoideCompleteBackup['etapas']> | undefined;
  const usuariosObj = parsed.usuarios as Partial<SteamanoideCompleteBackup['usuarios']> | undefined;
  const rolesObj = parsed.roles as Partial<SteamanoideCompleteBackup['roles']> | undefined;
  const rubricasObj = parsed.rubricas as Partial<SteamanoideCompleteBackup['rubricas']> | undefined;

  const mergedEtapas: EtapaRecord[] = Array.isArray(rawWorkspace?.etapas)
    ? rawWorkspace.etapas
    : Array.isArray(etapasObj?.todas)
    ? etapasObj.todas
    : [
        ...(Array.isArray(etapasObj?.etapa1) ? etapasObj.etapa1 : []),
        ...(Array.isArray(etapasObj?.etapa2) ? etapasObj.etapa2 : []),
        ...(Array.isArray(etapasObj?.etapa3) ? etapasObj.etapa3 : []),
        ...(Array.isArray(etapasObj?.etapa4) ? etapasObj.etapa4 : []),
        ...(Array.isArray(etapasObj?.etapa5) ? etapasObj.etapa5 : []),
        ...(Array.isArray(etapasObj?.etapa6) ? etapasObj.etapa6 : []),
        ...(Array.isArray(etapasObj?.etapa7) ? etapasObj.etapa7 : []),
      ];

  const workspace: WorkspaceData = {
    status: rawWorkspace?.status ?? {
      connected: true,
      permissionDenied: false,
      missingTables: [],
      etapa2MissingTables: [],
      etapa3MissingTables: [],
    },
    grupos: Array.isArray(rawWorkspace?.grupos)
      ? rawWorkspace.grupos
      : Array.isArray(panelProfe?.grupos)
      ? panelProfe.grupos
      : [],
    alumnos: Array.isArray(rawWorkspace?.alumnos)
      ? rawWorkspace.alumnos
      : Array.isArray(usuariosObj?.alumnos)
      ? usuariosObj.alumnos
      : [],
    etapas: mergedEtapas,
    evaluaciones: Array.isArray(rawWorkspace?.evaluaciones)
      ? rawWorkspace.evaluaciones
      : Array.isArray(rubricasObj?.evaluaciones)
      ? rubricasObj.evaluaciones
      : Array.isArray(panelProfe?.evaluaciones)
      ? panelProfe.evaluaciones
      : [],
    propuestas: Array.isArray(rawWorkspace?.propuestas)
      ? rawWorkspace.propuestas
      : Array.isArray(panelProfe?.propuestas)
      ? panelProfe.propuestas
      : [],
    votosEtapa2: Array.isArray(rawWorkspace?.votosEtapa2)
      ? rawWorkspace.votosEtapa2
      : Array.isArray(panelProfe?.votosEtapa2)
      ? panelProfe.votosEtapa2
      : [],
    rolesEtapa3: Array.isArray(rawWorkspace?.rolesEtapa3)
      ? rawWorkspace.rolesEtapa3
      : Array.isArray(rolesObj?.rolesEtapa3)
      ? rolesObj.rolesEtapa3
      : [],
  };

  // Restore localStorage entries (e.g., Etapa 5 Asesor IA General chats) without touching Supabase
  if (typeof window !== 'undefined' && window.localStorage) {
    const localSnapshot = parsed.localStorageSnapshot as Record<string, unknown> | undefined;
    if (localSnapshot && typeof localSnapshot === 'object') {
      for (const [k, v] of Object.entries(localSnapshot)) {
        if (k.startsWith('steamanoide_') && typeof v === 'string') {
          window.localStorage.setItem(k, v);
        }
      }
    }
    const asesorChats = parsed.asesorEtapa5Chats as Record<string, unknown> | undefined;
    if (asesorChats && typeof asesorChats === 'object') {
      for (const [k, v] of Object.entries(asesorChats)) {
        if (k.startsWith('steamanoide_etapa5_asesor_') && Array.isArray(v)) {
          window.localStorage.setItem(k, JSON.stringify(v));
        }
      }
    }
    window.dispatchEvent(new CustomEvent('steamanoide:backup-restored'));
  }

  const restoredSession =
    (usuariosObj?.session as SessionUser | null | undefined) ??
    (panelEst?.session as SessionUser | null | undefined) ??
    null;

  const restoredScreen: BackupScreen =
    panelEst?.screen === 'groups' || panelEst?.screen === 'teacher'
      ? panelEst.screen
      : 'workspace';

  return {
    workspace,
    session: restoredSession,
    pendingSession:
      (usuariosObj?.pendingSession as SessionUser | null | undefined) ?? null,
    screen: restoredScreen,
    selectedGroupId: panelEst?.selectedGroupId,
    selectedGroupNumero:
      typeof panelEst?.selectedGroupNumero === 'number' &&
      panelEst.selectedGroupNumero >= 1 &&
      panelEst.selectedGroupNumero <= 9
        ? panelEst.selectedGroupNumero
        : 1,
    selectedGroupCode:
      typeof panelEst?.selectedGroupCode === 'string'
        ? panelEst.selectedGroupCode
        : undefined,
    summary: {
      fecha: typeof parsed.fecha === 'string' ? parsed.fecha : getLocalDateYYYYMMDD(),
      gruposCount: workspace.grupos.length,
      alumnosCount: workspace.alumnos.length,
      etapasCount: workspace.etapas.length,
      propuestasCount: workspace.propuestas.length,
      evaluacionesCount: workspace.evaluaciones.length,
    },
  };
}
