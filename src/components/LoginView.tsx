import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  GraduationCap,
  KeyRound,
  LogIn,
  Sparkles,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  CLASS_ACCESS_CODE,
  formatGradoGG_G,
  GRADE_OPTIONS,
  GROUP_THEMES,
} from '../constants/steamConfig';
import type { GrupoRecord, SupabaseStatus } from '../types';
import { SupabaseSetupBanner } from './SupabaseSetupBanner';

interface LoginViewProps {
  grupos: GrupoRecord[];
  supabaseStatus: SupabaseStatus;
  retryingSupabase: boolean;
  onRetrySupabase: () => void;
  onCreateCodedGroup: (params: {
    documento: string;
    nombre: string;
    grado: string;
    correo?: string;
    grupoNumero: number;
  }) => Promise<{ codigoGrupo: string }>;
  onEnterCreatedGroup: () => void;
  onJoinGroupByCode: (params: {
    documento: string;
    nombre: string;
    grado: string;
    correo?: string;
    codigoGrupo: string;
  }) => Promise<void>;
  onReturningLogin: (params: {
    documento: string;
    codigoGrupo: string;
  }) => Promise<void>;
  onTeacherLogin: (nombre: string) => void;
  onDownloadBackup?: () => void;
  onRestoreBackup?: () => void;
}

export function LoginView({
  grupos,
  supabaseStatus,
  retryingSupabase,
  onRetrySupabase,
  onCreateCodedGroup,
  onEnterCreatedGroup,
  onJoinGroupByCode,
  onReturningLogin,
  onTeacherLogin,
  onDownloadBackup,
  onRestoreBackup,
}: LoginViewProps) {
  const [roleMode, setRoleMode] = useState<'student' | 'teacher'>('student');
  const [studentAction, setStudentAction] = useState<'create' | 'join' | 'returning'>('create');

  const [documento, setDocumento] = useState('');
  const [nombre, setNombre] = useState('');
  const [grado, setGrado] = useState<string>(GRADE_OPTIONS[0]);
  const [customGrado, setCustomGrado] = useState('');
  const [correo, setCorreo] = useState('');
  const [grupoNumero, setGrupoNumero] = useState<number>(1);
  const [codigoClase, setCodigoClase] = useState('');
  const [codigoGrupoJoin, setCodigoGrupoJoin] = useState('');

  const effectiveGrado =
    grado === 'OTRO'
      ? formatGradoGG_G(customGrado) || '06_1'
      : formatGradoGG_G(grado);

  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [teacherName, setTeacherName] = useState('Profe STEAM');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const studentGroups = GROUP_THEMES.filter((g) => g.numero >= 1 && g.numero <= 8);
  const testGroupTheme = GROUP_THEMES.find((g) => g.numero === 9);
  const selectedTheme = GROUP_THEMES.find((g) => g.numero === grupoNumero) ?? GROUP_THEMES[0];

  const handleCopyCode = async () => {
    if (!createdCode) return;
    try {
      await navigator.clipboard.writeText(createdCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2200);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (codigoClase.trim().toUpperCase() !== CLASS_ACCESS_CODE.trim().toUpperCase()) {
      setError('Clave incorrecta, pídesela a tu profe');
      return;
    }
    if (grado === 'OTRO' && !/^\d{2}_\d+$/.test(effectiveGrado)) {
      setError('Escribe el grado con formato GG_G (ejemplo: 06_5 o 10_3).');
      return;
    }
    setLoading(true);
    try {
      const res = await onCreateCodedGroup({
        documento,
        nombre,
        grado: effectiveGrado,
        correo,
        grupoNumero,
      });
      setCreatedCode(res.codigoGrupo);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el grupo en Supabase.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await onJoinGroupByCode({
        documento,
        nombre,
        grado: effectiveGrado,
        correo,
        codigoGrupo: codigoGrupoJoin,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo matricular en el grupo.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitReturning = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await onReturningLogin({
        documento,
        codigoGrupo: codigoGrupoJoin,
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'No pudimos verificar tu matrícula en Supabase.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitTeacher = (e: React.FormEvent) => {
    e.preventDefault();
    onTeacherLogin(teacherName.trim() || 'Profe STEAM');
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <SupabaseSetupBanner
        status={supabaseStatus}
        onRetry={onRetrySupabase}
        retrying={retryingSupabase}
      />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
        {/* Left column: Enrollment & Login Form */}
        <div className="lg:col-span-6 flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
          <div>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/src/assets/images/steamanoide_emblem_1795758524570.jpg"
                  alt="Emblema STEAMANOIDE"
                  referrerPolicy="no-referrer"
                  className="h-11 w-11 rounded-xl border border-slate-200 object-cover"
                />
                <div>
                  <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900">
                    STEAMANOIDE
                  </h1>
                  <p className="text-xs text-slate-500">
                    Matrícula en Supabase · Máximo 4 alumnos por grupo
                  </p>
                </div>
              </div>

              {(onDownloadBackup || onRestoreBackup) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {onDownloadBackup && (
                    <button
                      type="button"
                      onClick={onDownloadBackup}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-800 hover:bg-slate-100"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Hacer copia de respaldo</span>
                    </button>
                  )}
                  {onRestoreBackup && (
                    <button
                      type="button"
                      onClick={onRestoreBackup}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-800 hover:bg-slate-50"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Restaurar copia</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Interactive Role Segmented Control */}
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setRoleMode('student');
                  setError('');
                }}
                className={`min-h-[44px] rounded-lg px-3 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                  roleMode === 'student'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Soy Estudiante
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoleMode('teacher');
                  setError('');
                }}
                className={`min-h-[44px] rounded-lg px-3 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                  roleMode === 'teacher'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Panel del Profe
              </button>
            </div>

            {roleMode === 'student' ? (
              createdCode ? (
                <div className="space-y-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5">
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800">
                      <Check className="h-4 w-4" />
                      Grupo creado y matrícula guardada en Supabase
                    </span>
                    <h2 className="font-display text-xl font-extrabold text-slate-900">
                      ¡Comparte esta clave con tu equipo!
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600">
                      Hasta 3 compañeros más pueden unirse a tu grupo usando esta clave (máximo 4 alumnos por grupo). Guárdala también para entrar desde otro dispositivo.
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-emerald-300 bg-white px-4 py-3">
                    <span className="font-mono text-xl sm:text-2xl font-extrabold tracking-wider text-slate-900 select-all">
                      {createdCode}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
                    >
                      {copiedCode ? (
                        <>
                          <Check className="h-4 w-4 text-emerald-600" />
                          <span>Clave copiada</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          <span>Copiar clave</span>
                        </>
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={onEnterCreatedGroup}
                    style={{ backgroundColor: selectedTheme.hex }}
                    className="flex w-full min-h-[50px] items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold text-white shadow-sm hover:opacity-95 transition-opacity"
                  >
                    <span>Entrar a mi grupo</span>
                    <ArrowRight className="h-5 w-5" />
                  </button>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* 3 Student Actions: Create, Join, Returning */}
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setStudentAction('create');
                        setError('');
                      }}
                      className={`flex min-h-[44px] flex-col sm:flex-row items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] sm:text-xs font-semibold transition-colors ${
                        studentAction === 'create'
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <UserPlus className="h-3.5 w-3.5 shrink-0" />
                      <span>Crear grupo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStudentAction('join');
                        setError('');
                      }}
                      className={`flex min-h-[44px] flex-col sm:flex-row items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] sm:text-xs font-semibold transition-colors ${
                        studentAction === 'join'
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <KeyRound className="h-3.5 w-3.5 shrink-0" />
                      <span>Unirse con clave</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStudentAction('returning');
                        setError('');
                      }}
                      className={`flex min-h-[44px] flex-col sm:flex-row items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] sm:text-xs font-semibold transition-colors ${
                        studentAction === 'returning'
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <LogIn className="h-3.5 w-3.5 shrink-0" />
                      <span>Volver a entrar</span>
                    </button>
                  </div>

                  {studentAction === 'create' && (
                    <form onSubmit={handleSubmitCreate} className="space-y-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="doc-create"
                            className="mb-1.5 block text-sm font-semibold text-slate-800"
                          >
                            Número de documento
                          </label>
                          <input
                            id="doc-create"
                            type="text"
                            inputMode="numeric"
                            required
                            value={documento}
                            onChange={(e) => setDocumento(e.target.value)}
                            placeholder="Ej. 1045678912"
                            className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="grade-create"
                            className="mb-1.5 block text-sm font-semibold text-slate-800"
                          >
                            Grado (GG_G)
                          </label>
                          <select
                            id="grade-create"
                            value={grado}
                            onChange={(e) => setGrado(e.target.value)}
                            className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                          >
                            {GRADE_OPTIONS.map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                            <option value="OTRO">Otro grado (ej: 06_5)</option>
                          </select>
                        </div>
                      </div>

                      {grado === 'OTRO' && (
                        <div>
                          <label
                            htmlFor="custom-grade-create"
                            className="mb-1.5 block text-sm font-semibold text-slate-800"
                          >
                            Escribe tu grado (formato GG_G, ej: 06_5)
                          </label>
                          <input
                            id="custom-grade-create"
                            type="text"
                            required
                            value={customGrado}
                            onChange={(e) => setCustomGrado(e.target.value.toUpperCase())}
                            placeholder="06_5"
                            className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm uppercase text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                          />
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor="name-create"
                          className="mb-1.5 block text-sm font-semibold text-slate-800"
                        >
                          Nombre completo
                        </label>
                        <input
                          id="name-create"
                          type="text"
                          required
                          value={nombre}
                          onChange={(e) => setNombre(e.target.value)}
                          placeholder="Ej. Valeria Mendoza López"
                          className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="email-create"
                            className="mb-1.5 block text-sm font-semibold text-slate-800"
                          >
                            Correo <span className="font-normal text-slate-400">(opcional)</span>
                          </label>
                          <input
                            id="email-create"
                            type="email"
                            value={correo}
                            onChange={(e) => setCorreo(e.target.value)}
                            placeholder="estudiante@colegio.edu"
                            className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="class-code"
                            className="mb-1.5 block text-sm font-semibold text-slate-800"
                          >
                            Clave de clase
                          </label>
                          <input
                            id="class-code"
                            type="password"
                            required
                            value={codigoClase}
                            onChange={(e) => setCodigoClase(e.target.value)}
                            placeholder="Clave del profe"
                            className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="mb-2 flex items-center justify-between text-sm">
                          <span className="font-semibold text-slate-800">
                            Elige tu equipo (E1 al E8)
                          </span>
                          <span className="font-mono text-xs text-slate-500">
                            {effectiveGrado}-E{grupoNumero}-XXXX
                          </span>
                        </div>

                        <div className="grid grid-cols-4 gap-2">
                          {studentGroups.map((theme) => {
                            const customGroup = grupos.find(
                              (g) => !g.codigo_grupo && g.numero === theme.numero
                            );
                            const isSelected = grupoNumero === theme.numero;
                            return (
                              <button
                                key={theme.numero}
                                type="button"
                                onClick={() => setGrupoNumero(theme.numero)}
                                style={{
                                  backgroundColor: isSelected ? theme.hex : theme.softBg,
                                  borderColor: isSelected ? theme.hex : theme.softBorder,
                                  color: isSelected ? '#FFFFFF' : theme.textAccent,
                                }}
                                className="flex min-h-[48px] flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-transform active:scale-[0.98]"
                              >
                                <span className="font-display text-sm font-bold tabular-nums">
                                  E{theme.numero}
                                </span>
                                <span className="max-w-full truncate text-[10px] font-medium opacity-90">
                                  {customGroup?.nombre &&
                                  customGroup.nombre !== `Equipo ${theme.numero}` &&
                                  customGroup.nombre !== `Grupo ${theme.numero}`
                                    ? customGroup.nombre
                                    : theme.colorName.split(' ')[0]}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {testGroupTheme && (
                          <button
                            type="button"
                            onClick={() => setGrupoNumero(9)}
                            style={{
                              backgroundColor:
                                grupoNumero === 9 ? testGroupTheme.hex : testGroupTheme.softBg,
                              borderColor:
                                grupoNumero === 9
                                  ? testGroupTheme.hex
                                  : testGroupTheme.softBorder,
                              color:
                                grupoNumero === 9 ? '#FFFFFF' : testGroupTheme.textAccent,
                            }}
                            className="mt-2 flex w-full min-h-[40px] items-center justify-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors"
                          >
                            <span>E9 · Equipo de prueba</span>
                          </button>
                        )}
                      </div>

                      {error && (
                        <div
                          role="alert"
                          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
                        >
                          {error}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={loading}
                        style={{ backgroundColor: selectedTheme.hex }}
                        className="flex w-full min-h-[50px] items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold text-white shadow-sm hover:opacity-95 active:scale-[0.99] disabled:opacity-60 transition-all"
                      >
                        <span>
                          {loading
                            ? 'Creando equipo en Supabase...'
                            : `Crear ${effectiveGrado}-E${grupoNumero} y generar código`}
                        </span>
                        <ArrowRight className="h-5 w-5" />
                      </button>
                    </form>
                  )}

                  {studentAction === 'join' && (
                    <form onSubmit={handleSubmitJoin} className="space-y-4">
                      <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs sm:text-sm text-slate-600">
                        Si un compañero ya creó el grupo, llena tus datos y escribe la clave del grupo (máximo 4 alumnos por grupo).
                      </p>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="doc-join"
                            className="mb-1.5 block text-sm font-semibold text-slate-800"
                          >
                            Número de documento
                          </label>
                          <input
                            id="doc-join"
                            type="text"
                            inputMode="numeric"
                            required
                            value={documento}
                            onChange={(e) => setDocumento(e.target.value)}
                            placeholder="Ej. 1045678912"
                            className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="grade-join"
                            className="mb-1.5 block text-sm font-semibold text-slate-800"
                          >
                            Grado
                          </label>
                          <select
                            id="grade-join"
                            value={grado}
                            onChange={(e) => setGrado(e.target.value)}
                            className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                          >
                            {GRADE_OPTIONS.map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                            <option value="OTRO">Otro grado (ej: 06_5)</option>
                          </select>
                        </div>
                      </div>

                      {grado === 'OTRO' && (
                        <div>
                          <label
                            htmlFor="custom-grade-join"
                            className="mb-1.5 block text-sm font-semibold text-slate-800"
                          >
                            Grado (formato GG_G, ej: 06_5)
                          </label>
                          <input
                            id="custom-grade-join"
                            type="text"
                            required
                            value={customGrado}
                            onChange={(e) => setCustomGrado(e.target.value.toUpperCase())}
                            placeholder="06_5"
                            className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm uppercase text-slate-900 focus:border-slate-900 focus:outline-none"
                          />
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor="name-join"
                          className="mb-1.5 block text-sm font-semibold text-slate-800"
                        >
                          Nombre completo
                        </label>
                        <input
                          id="name-join"
                          type="text"
                          required
                          value={nombre}
                          onChange={(e) => setNombre(e.target.value)}
                          placeholder="Ej. Mateo Rojas Gómez"
                          className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="email-join"
                          className="mb-1.5 block text-sm font-semibold text-slate-800"
                        >
                          Correo <span className="font-normal text-slate-400">(opcional)</span>
                        </label>
                        <input
                          id="email-join"
                          type="email"
                          value={correo}
                          onChange={(e) => setCorreo(e.target.value)}
                          placeholder="estudiante@colegio.edu"
                          className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="group-code-join"
                          className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-800"
                        >
                          <KeyRound className="h-4 w-4 text-slate-500" />
                          Código del grupo
                        </label>
                        <input
                          id="group-code-join"
                          type="text"
                          required
                          value={codigoGrupoJoin}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase();
                            setCodigoGrupoJoin(val);
                            const prefixMatch = val.match(/^([A-Z0-9_]+)-[EG][1-9]-/);
                            if (prefixMatch && prefixMatch[1]) {
                              const detected = prefixMatch[1];
                              if (
                                (GRADE_OPTIONS as readonly string[]).includes(detected)
                              ) {
                                setGrado(detected);
                              } else {
                                setGrado('OTRO');
                                setCustomGrado(detected);
                              }
                            }
                          }}
                          placeholder="10_3-E9-KXT2"
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 font-mono text-base uppercase tracking-wider text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                        />
                      </div>

                      {error && (
                        <div
                          role="alert"
                          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
                        >
                          {error}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={loading}
                        className="flex w-full min-h-[50px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-base font-bold text-white shadow-sm hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60 transition-all"
                      >
                        <span>
                          {loading ? 'Matriculando en Supabase...' : 'Matricularme y entrar'}
                        </span>
                        <ArrowRight className="h-5 w-5" />
                      </button>
                    </form>
                  )}

                  {studentAction === 'returning' && (
                    <form onSubmit={handleSubmitReturning} className="space-y-4">
                      <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs sm:text-sm text-slate-600">
                        ¿Ya te matriculaste antes o entras desde otro dispositivo? Escribe tu número de documento y la clave de tu grupo.
                      </p>

                      <div>
                        <label
                          htmlFor="doc-returning"
                          className="mb-1.5 block text-sm font-semibold text-slate-800"
                        >
                          Número de documento
                        </label>
                        <input
                          id="doc-returning"
                          type="text"
                          inputMode="numeric"
                          required
                          value={documento}
                          onChange={(e) => setDocumento(e.target.value)}
                          placeholder="Ej. 1045678912"
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 font-mono text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="group-code-returning"
                          className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-800"
                        >
                          <KeyRound className="h-4 w-4 text-slate-500" />
                          Clave del grupo
                        </label>
                        <input
                          id="group-code-returning"
                          type="text"
                          required
                          value={codigoGrupoJoin}
                          onChange={(e) => setCodigoGrupoJoin(e.target.value.toUpperCase())}
                          placeholder="10_3-E9-KXT2"
                          className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 font-mono text-base uppercase tracking-wider text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                        />
                      </div>

                      {error && (
                        <div
                          role="alert"
                          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
                        >
                          {error}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={loading}
                        className="flex w-full min-h-[50px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-base font-bold text-white shadow-sm hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60 transition-all"
                      >
                        <span>{loading ? 'Verificando en Supabase...' : 'Entrar a mi grupo'}</span>
                        <ArrowRight className="h-5 w-5" />
                      </button>
                    </form>
                  )}
                </div>
              )
            ) : (
              <form onSubmit={handleSubmitTeacher} className="space-y-5">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 leading-relaxed">
                  <div className="mb-1 flex items-center gap-2 font-display font-bold text-slate-900">
                    <GraduationCap className="h-4 w-4 text-slate-700" />
                    Vista de Supervisión y Evaluación
                  </div>
                  Revisa las propuestas individuales de Etapa 1 por cada alumno, el trabajo colaborativo desde Etapa 2, califica con la rúbrica 1 a 5 y descarga PDF o Excel.
                </div>

                <div>
                  <label
                    htmlFor="teacher-name"
                    className="mb-1.5 block text-sm font-semibold text-slate-800"
                  >
                    Nombre del docente
                  </label>
                  <input
                    id="teacher-name"
                    type="text"
                    value={teacherName}
                    onChange={(e) => setTeacherName(e.target.value)}
                    placeholder="Profe STEAM"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>

                <button
                  type="submit"
                  className="flex w-full min-h-[50px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-base font-bold text-white hover:bg-slate-800 active:scale-[0.99] transition-all"
                >
                  <span>Abrir Panel del Profe</span>
                  <ArrowRight className="h-5 w-5" />
                </button>
              </form>
            )}
          </div>

          <p className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
            Matrícula guardada en Supabase · Máximo 4 alumnos por grupo · Acceso desde cualquier dispositivo.
          </p>
        </div>

        {/* Right column: Hero Lab Visual */}
        <div className="lg:col-span-6 flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="relative flex-1 min-h-[240px] lg:min-h-[380px] bg-slate-100">
            {!heroImgFailed ? (
              <img
                src="/src/assets/images/steamanoide_hero_lab_1795758524131.jpg"
                alt="Mesa de trabajo STEAM con prototipos, cuaderno de bocetos y electrónica"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-blue-50 via-slate-50 to-emerald-50 p-8 text-center">
                <Sparkles className="mb-3 h-10 w-10 text-blue-600" />
                <p className="font-display text-lg font-bold text-slate-900">
                  Laboratorio de Proyectos STEAM
                </p>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent p-6 text-white">
              <p className="text-xs font-medium text-slate-200">
                ABP · Design Thinking · Indagación
              </p>
              <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold leading-snug text-balance">
                Del problema real a tu prototipo en la Expo STEAM
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-slate-200 border-t border-slate-200 bg-white">
            <div className="p-4 text-center sm:text-left">
              <div className="font-display text-xl font-extrabold tabular-nums text-slate-900">
                8+1
              </div>
              <div className="mt-0.5 text-xs text-slate-600">Grupos y prueba</div>
            </div>
            <div className="p-4 text-center sm:text-left">
              <div className="font-display text-xl font-extrabold tabular-nums text-slate-900">
                7
              </div>
              <div className="mt-0.5 text-xs text-slate-600">Etapas guiadas</div>
            </div>
            <div className="p-4 text-center sm:text-left">
              <div className="flex items-center justify-center sm:justify-start gap-1.5 font-display text-xl font-extrabold text-slate-900">
                <Users className="h-5 w-5 text-blue-600" />
                <span>4</span>
              </div>
              <div className="mt-0.5 text-xs text-slate-600">Cupos por grupo</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
