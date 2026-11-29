import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { GROUP_THEMES, STAGES } from '../constants/steamConfig';
import type { AlumnoRecord, EtapaRecord, EvaluacionRecord, GrupoRecord } from '../types';

interface ExportPayload {
  grupos: GrupoRecord[];
  alumnos: AlumnoRecord[];
  etapas: EtapaRecord[];
  evaluaciones: EvaluacionRecord[];
}

export function exportReportPDF({ grupos, alumnos, etapas, evaluaciones }: ExportPayload) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const fecha = new Date().toLocaleDateString('es-ES', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const codedGroups = grupos.filter((g) => Boolean(g.codigo_grupo));
  const exportGroups = [
    ...codedGroups.map((g) => ({
      id: g.id,
      numero: g.numero,
      nombre: g.nombre,
      proyecto_titulo: g.proyecto_titulo || '',
      codigo_grupo: g.codigo_grupo || '',
    })),
    ...GROUP_THEMES.map((theme) => {
      const g = grupos.find((item) => !item.codigo_grupo && item.numero === theme.numero);
      return {
        id: g?.id,
        numero: theme.numero,
        nombre: g?.nombre || theme.nombreDefault,
        proyecto_titulo: g?.proyecto_titulo || '',
        codigo_grupo: '',
      };
    }),
  ];

  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('STEAMANOIDE — Reporte General de Proyectos', 14, 18);

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generado desde Supabase el ${fecha} · ${exportGroups.length} Grupos · 7 Etapas STEAM`,
    14,
    25
  );

  const summaryRows = exportGroups.map((g) => {
    const members = alumnos.filter((a) => {
      if ((a.rol || 'alumno').toLowerCase() === 'docente') return false;
      if (g.codigo_grupo && a.codigo) {
        return a.codigo.toUpperCase() === g.codigo_grupo.toUpperCase();
      }
      return g.id !== undefined && a.grupo_id !== null && a.grupo_id !== undefined
        ? String(a.grupo_id) === String(g.id) && !a.codigo
        : !g.codigo_grupo && !a.codigo && a.grupo_numero === g.numero;
    });
    const groupStages = etapas.filter((e) =>
      g.codigo_grupo && e.codigo_grupo
        ? e.codigo_grupo === g.codigo_grupo
        : g.id !== undefined && e.grupo_id !== null && e.grupo_id !== undefined
        ? String(e.grupo_id) === String(g.id)
        : !e.codigo_grupo && e.grupo_numero === g.numero
    );
    const completedCount = new Set(
      groupStages.filter((e) => e.completada).map((e) => e.etapa_numero)
    ).size;
    const ev = evaluaciones.find((e) =>
      g.codigo_grupo && e.codigo_grupo
        ? e.codigo_grupo === g.codigo_grupo
        : g.id !== undefined && e.grupo_id !== null && e.grupo_id !== undefined
        ? String(e.grupo_id) === String(g.id)
        : !e.codigo_grupo && e.grupo_numero === g.numero
    );
    return [
      g.codigo_grupo || g.nombre,
      g.proyecto_titulo || g.nombre,
      members.map((m) => m.nombre).join(', ') || 'Sin integrantes',
      `${completedCount} / 7`,
      ev ? `${ev.promedio?.toFixed(2) ?? '—'} / 5` : 'Sin evaluar',
    ];
  });

  autoTable(doc, {
    startY: 31,
    head: [['Grupo / Código', 'Proyecto', 'Estudiantes', 'Etapas Listas', 'Rúbrica']],
    body: summaryRows,
    styles: { fontSize: 8.5, cellPadding: 3 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  const finalYAfterSummary =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 110;

  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('Evaluaciones con Rúbrica (1 a 5) y Notas del Docente', 14, finalYAfterSummary + 12);

  const evalRows = exportGroups.map((g) => {
    const ev = evaluaciones.find((e) =>
      g.codigo_grupo && e.codigo_grupo
        ? e.codigo_grupo === g.codigo_grupo
        : g.id !== undefined && e.grupo_id !== null && e.grupo_id !== undefined
        ? String(e.grupo_id) === String(g.id)
        : !e.codigo_grupo && e.grupo_numero === g.numero
    );
    if (!ev) {
      return [g.codigo_grupo || g.nombre, '—', '—', '—', '—', '—', '—', 'Sin notas'];
    }
    return [
      g.codigo_grupo || g.nombre,
      String(ev.criterio_problema),
      String(ev.criterio_mapa),
      String(ev.criterio_solucion),
      String(ev.criterio_prototipo),
      String(ev.criterio_expo),
      ev.promedio?.toFixed(2) ?? '—',
      ev.notas || '—',
    ];
  });

  autoTable(doc, {
    startY: finalYAfterSummary + 16,
    head: [['Grupo', 'Prob.', 'Mapa', 'Sol.', 'Prot.', 'Expo', 'Prom.', 'Notas del Profe']],
    body: evalRows,
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [37, 99, 235], textColor: 255 },
    columnStyles: {
      7: { cellWidth: 55 },
    },
  });

  doc.addPage();
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('Detalle de Avances por Etapa y Alumno', 14, 18);

  const stageRows: string[][] = etapas
    .filter((rec) => rec.contenido || rec.completada || rec.foto_url)
    .map((rec) => {
      const stName =
        STAGES.find((s) => s.numero === rec.etapa_numero)?.nombreCompleto ??
        `Etapa ${rec.etapa_numero}`;
      const owner =
        rec.etapa_numero === 1
          ? rec.alumno_nombre || rec.creado_por || rec.ultimo_editor || 'Alumno'
          : 'Grupal';
      return [
        rec.codigo_grupo || `G${rec.grupo_numero}`,
        stName,
        owner,
        rec.completada ? 'Lista' : 'Borrador',
        rec.contenido ? rec.contenido.slice(0, 130) : 'Sin texto',
        `${rec.comentarios?.length ?? 0} cmts`,
      ];
    });

  autoTable(doc, {
    startY: 24,
    head: [['Grupo', 'Etapa', 'Autor', 'Estado', 'Evidencia escrita', 'Comentarios']],
    body:
      stageRows.length > 0
        ? stageRows
        : [['—', '—', '—', '—', 'Sin avances guardados aún en Supabase', '—']],
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    columnStyles: {
      4: { cellWidth: 68 },
    },
  });

  doc.save(`STEAMANOIDE_Reporte_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportReportExcel({ grupos, alumnos, etapas, evaluaciones }: ExportPayload) {
  const wb = XLSX.utils.book_new();

  const gruposSheetData = grupos.map((g) => {
    const members = alumnos.filter((a) => {
      if ((a.rol || 'alumno').toLowerCase() === 'docente') return false;
      if (g.codigo_grupo && a.codigo) {
        return a.codigo.toUpperCase() === g.codigo_grupo.toUpperCase();
      }
      return a.grupo_id !== null && a.grupo_id !== undefined
        ? String(a.grupo_id) === String(g.id) && !a.codigo
        : !a.codigo && a.grupo_numero === g.numero;
    });
    const groupStages = etapas.filter((e) =>
      g.codigo_grupo && e.codigo_grupo
        ? e.codigo_grupo === g.codigo_grupo
        : e.grupo_id !== null && e.grupo_id !== undefined
        ? String(e.grupo_id) === String(g.id)
        : e.grupo_numero === g.numero
    );
    const ev = evaluaciones.find((e) =>
      g.codigo_grupo && e.codigo_grupo
        ? e.codigo_grupo === g.codigo_grupo
        : e.grupo_id !== null && e.grupo_id !== undefined
        ? String(e.grupo_id) === String(g.id)
        : e.grupo_numero === g.numero
    );
    return {
      Codigo_Grupo: g.codigo_grupo || '',
      Grado: g.grado || '',
      Grupo: g.nombre,
      Titulo_Proyecto: g.proyecto_titulo || '',
      Cantidad_Alumnos: members.length,
      Integrantes: members.map((m) => m.nombre).join(', '),
      Etapas_Completadas: new Set(
        groupStages.filter((e) => e.completada).map((e) => e.etapa_numero)
      ).size,
      Promedio_Rubrica: ev?.promedio ?? '',
      Notas_Docente: ev?.notas ?? '',
    };
  });
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      gruposSheetData.length > 0 ? gruposSheetData : [{ Info: 'Sin grupos en Supabase' }]
    ),
    'Resumen_Grupos'
  );

  const alumnosSheetData = alumnos.map((a) => ({
    ID: a.id,
    Documento: a.documento || '',
    Nombre: a.nombre,
    Grado: a.grado || '',
    Correo: a.correo || '',
    Grupo: `Grupo ${a.grupo_numero}`,
    Codigo: a.codigo || '',
    Rol: a.rol || 'alumno',
    Registrado: a.created_at ? new Date(a.created_at).toLocaleString('es-ES') : '',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      alumnosSheetData.length > 0 ? alumnosSheetData : [{ Info: 'Sin alumnos registrados aún' }]
    ),
    'Alumnos'
  );

  const etapasSheetData = etapas.map((e) => ({
    Codigo_Grupo: e.codigo_grupo || `G${e.grupo_numero}`,
    Grupo: `Grupo ${e.grupo_numero}`,
    Etapa_Numero: e.etapa_numero,
    Etapa_Titulo: STAGES.find((s) => s.numero === e.etapa_numero)?.titulo ?? e.titulo ?? '',
    Alumno_Etapa1: e.etapa_numero === 1 ? e.alumno_nombre || e.creado_por || '' : 'Grupal',
    Estado: e.completada ? 'Completada' : 'En progreso',
    Actividades_Hechas: e.actividades_completadas?.length ?? 0,
    Contenido: e.contenido || '',
    Tiene_Foto: e.foto_url ? 'Sí' : 'No',
    Mensajes_Mentor: e.chat_historial?.length ?? 0,
    Comentarios: e.comentarios?.length ?? 0,
    Ultimo_Editor: e.ultimo_editor || '',
    Actualizado: e.updated_at ? new Date(e.updated_at).toLocaleString('es-ES') : '',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      etapasSheetData.length > 0 ? etapasSheetData : [{ Info: 'Sin etapas guardadas aún' }]
    ),
    'Etapas'
  );

  const evalsSheetData = evaluaciones.map((ev) => ({
    Codigo_Grupo: ev.codigo_grupo || '',
    Grupo: `Grupo ${ev.grupo_numero}`,
    Criterio_1_Problema: ev.criterio_problema,
    Criterio_2_Mapa: ev.criterio_mapa,
    Criterio_3_Solucion: ev.criterio_solucion,
    Criterio_4_Prototipo: ev.criterio_prototipo,
    Criterio_5_Expo: ev.criterio_expo,
    Promedio_1_a_5: ev.promedio ?? '',
    Notas: ev.notas,
    Evaluador: ev.evaluador || 'Profe STEAM',
    Actualizado: ev.updated_at ? new Date(ev.updated_at).toLocaleString('es-ES') : '',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      evalsSheetData.length > 0 ? evalsSheetData : [{ Info: 'Sin evaluaciones guardadas aún' }]
    ),
    'Evaluaciones'
  );

  XLSX.writeFile(wb, `STEAMANOIDE_Datos_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
