import { useState } from 'react';
import { AlertTriangle, Check, Copy, Database, RefreshCw } from 'lucide-react';
import { SUPABASE_SETUP_SQL } from '../constants/steamConfig';
import type { SupabaseStatus } from '../types';

interface SupabaseSetupBannerProps {
  status: SupabaseStatus;
  onRetry: () => void;
  retrying: boolean;
}

export function SupabaseSetupBanner({ status, onRetry, retrying }: SupabaseSetupBannerProps) {
  const [showSql, setShowSql] = useState(false);
  const [copied, setCopied] = useState(false);

  if (status.connected) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:p-5 text-slate-900">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-base font-bold text-slate-900">
              {status.permissionDenied
                ? 'Faltan permisos en Supabase para leer y guardar las tablas'
                : status.needsMigration
                ? 'Actualiza el esquema en Supabase (sin borrar tus datos)'
                : 'No se pudo leer alguna tabla de Supabase'}
            </h3>
            <p className="text-sm text-slate-700 leading-relaxed">
              {status.permissionDenied
                ? 'Tus tablas existen en Supabase, pero el rol anon aún no tiene permisos SELECT / INSERT / UPDATE. Ejecuta el script SQL en tu SQL Editor de Supabase y vuelve a intentar.'
                : status.needsMigration
                ? 'Para guardar 1 fila por alumno en Etapa 1 y soportar códigos únicos por grado sin sobrescribir, ejecuta el script SQL en Supabase (conserva todos los registros existentes).'
                : `Detalle técnico: ${status.errorMessage || 'Error de conexión con Supabase.'}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSql((prev) => !prev)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-amber-100/50 transition-colors whitespace-nowrap"
          >
            <Database className="h-4 w-4" />
            {showSql ? 'Ocultar SQL' : 'Ver script SQL'}
          </button>
          <button
            type="button"
            onClick={onRetry}
            disabled={retrying}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} />
            {retrying ? 'Verificando...' : 'Reintentar conexión'}
          </button>
        </div>
      </div>

      {showSql && (
        <div className="mt-4 border-t border-amber-200 pt-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              Pega este SQL en Supabase · SQL Editor y presiona Run
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copiado' : 'Copiar SQL'}
            </button>
          </div>
          <pre className="max-h-64 overflow-auto rounded-xl bg-slate-900 p-3.5 font-mono text-xs text-slate-100 leading-relaxed">
            {SUPABASE_SETUP_SQL}
          </pre>
        </div>
      )}
    </div>
  );
}
