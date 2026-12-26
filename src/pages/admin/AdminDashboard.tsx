import {
  collection,
  doc,
  getCountFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck,
  CalendarRange,
  Check,
  Database,
  FileSpreadsheet,
  Palette,
  RotateCcw,
  Users,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { AppLogo, isValidLogoUrl } from '../../components/AppLogo';
import type { NavRoute } from '../../components/AppShell';
import { MonthlyAttendanceChart } from '../../components/MonthlyAttendanceChart';
import { OverallExportPanel } from '../../components/OverallExportPanel';
import { useAuth } from '../../contexts/AuthContext';
import { seedSampleMathData } from '../../lib/demoSeed';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { MathText } from '../../lib/math';
import {
  FIELD_LIMITS,
  type AcademicSettings,
  type AppIdentity,
  type AttendanceSession,
  type Classroom,
  type LearningJournal,
  type SemesterType,
} from '../../types/lms';

interface AdminDashboardProps {
  classes: Classroom[];
  academicSettings: AcademicSettings;
  appIdentity: AppIdentity;
  onRefreshClasses: () => Promise<void>;
  onRefreshAcademicSettings: () => Promise<void>;
  onRefreshAppIdentity: () => Promise<void>;
  onNavigate: (route: NavRoute) => void;
}

export function AdminDashboard({
  classes,
  academicSettings,
  appIdentity,
  onRefreshClasses,
  onRefreshAcademicSettings,
  onRefreshAppIdentity,
  onNavigate,
}: AdminDashboardProps) {
  const { profile } = useAuth();
  const [totalStudents, setTotalStudents] = useState(0);
  const [totalJournals, setTotalJournals] = useState(0);
  const [totalAssessments, setTotalAssessments] = useState(0);
  const [allSessions, setAllSessions] = useState<AttendanceSession[]>([]);
  const [recentSessions, setRecentSessions] = useState<AttendanceSession[]>([]);
  const [recentJournals, setRecentJournals] = useState<LearningJournal[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  // Active semester settings state
  const [semesterDraft, setSemesterDraft] = useState<SemesterType>(academicSettings.activeSemester);
  const [academicYearDraft, setAcademicYearDraft] = useState(academicSettings.academicYear);
  const [syncToClasses, setSyncToClasses] = useState(true);
  const [savingSemester, setSavingSemester] = useState(false);
  const [semesterFeedback, setSemesterFeedback] = useState<string | null>(null);
  const [semesterError, setSemesterError] = useState<string | null>(null);

  // App identity settings state
  const [appNameDraft, setAppNameDraft] = useState(appIdentity.appName);
  const [logoUrlDraft, setLogoUrlDraft] = useState(appIdentity.logoUrl);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [identityFeedback, setIdentityFeedback] = useState<string | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);

  const loadDashboard = async () => {
    if (!auth.currentUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const studentCountSnap = await getCountFromServer(
        query(collection(db, 'users'), where('role', '==', 'siswa'))
      );
      const classStudentSum = classes.reduce((acc, c) => acc + (c.studentCount || 0), 0);
      setTotalStudents(Math.max(studentCountSnap.data().count, classStudentSum));

      const journalCountSnap = await getCountFromServer(collection(db, 'learning_journals'));
      setTotalJournals(journalCountSnap.data().count);

      const assessCountSnap = await getCountFromServer(collection(db, 'grade_assessments'));
      setTotalAssessments(assessCountSnap.data().count);

      const attSnap = await getDocs(
        query(collection(db, 'attendance_sessions'), orderBy('date', 'desc'), limit(200))
      );
      const loadedSessions = attSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AttendanceSession, 'id'>),
      }));
      setAllSessions(loadedSessions);
      setRecentSessions(loadedSessions.slice(0, 5));

      const jSnap = await getDocs(
        query(collection(db, 'learning_journals'), orderBy('date', 'desc'), limit(4))
      );
      setRecentJournals(
        jSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LearningJournal, 'id'>) }))
      );
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, 'admin_dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classes.length]);

  useEffect(() => {
    setSemesterDraft(academicSettings.activeSemester);
    setAcademicYearDraft(academicSettings.academicYear);
  }, [academicSettings.activeSemester, academicSettings.academicYear]);

  useEffect(() => {
    setAppNameDraft(appIdentity.appName);
    setLogoUrlDraft(appIdentity.logoUrl);
  }, [appIdentity.appName, appIdentity.logoUrl]);

  const handleSaveAppIdentity = async (e: FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !profile?.uid) return;
    setIdentityError(null);
    setIdentityFeedback(null);

    const cleanName = appNameDraft.trim();
    const cleanLogo = logoUrlDraft.trim();

    if (cleanName.length < 1 || cleanName.length > FIELD_LIMITS.APP_NAME_MAX) {
      setIdentityError(`Nama aplikasi wajib diisi (1–${FIELD_LIMITS.APP_NAME_MAX} karakter).`);
      return;
    }

    if (cleanLogo.length > FIELD_LIMITS.LOGO_URL_MAX) {
      setIdentityError(`Link logo maksimal ${FIELD_LIMITS.LOGO_URL_MAX} karakter.`);
      return;
    }

    if (cleanLogo && !isValidLogoUrl(cleanLogo)) {
      setIdentityError('Link logo harus berupa URL valid yang diawali https:// atau http://');
      return;
    }

    setSavingIdentity(true);
    try {
      await setDoc(doc(db, 'app_settings', 'identity'), {
        appName: cleanName,
        logoUrl: cleanLogo,
        updatedBy: profile.uid,
        updatedAt: serverTimestamp(),
      });
      await onRefreshAppIdentity();
      setIdentityFeedback(`Identitas aplikasi berhasil disimpan sebagai "${cleanName}".`);
      setTimeout(() => setIdentityFeedback(null), 4500);
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.WRITE, 'app_settings/identity');
    } finally {
      setSavingIdentity(false);
    }
  };

  const handleResetIdentityDraft = () => {
    setIdentityError(null);
    setIdentityFeedback(null);
    setAppNameDraft('MathDesk');
    setLogoUrlDraft('');
  };

  const handleSaveAcademicSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !profile?.uid) return;
    setSemesterError(null);
    setSemesterFeedback(null);

    const cleanYear = academicYearDraft.trim();
    if (cleanYear.length < 4 || cleanYear.length > 20) {
      setSemesterError('Tahun ajaran harus antara 4 hingga 20 karakter (contoh: 2026/2027).');
      return;
    }

    setSavingSemester(true);
    try {
      await setDoc(doc(db, 'app_settings', 'academic'), {
        activeSemester: semesterDraft,
        academicYear: cleanYear,
        updatedBy: profile.uid,
        updatedAt: serverTimestamp(),
      });

      if (syncToClasses && classes.length > 0) {
        const batch = writeBatch(db);
        let hasUpdates = false;

        classes.forEach((cls) => {
          if (cls.academicYear !== cleanYear) {
            batch.update(doc(db, 'classes', cls.id), {
              academicYear: cleanYear,
              updatedAt: serverTimestamp(),
            });
            hasUpdates = true;
          }
        });

        const cfgSnap = await getDocs(query(collection(db, 'grade_configs'), limit(100)));
        const validClassIds = new Set(classes.map((c) => c.id));
        cfgSnap.docs.forEach((d) => {
          if (!validClassIds.has(d.id)) return;
          const data = d.data() as { semester?: string; academicYear?: string };
          if (data.semester !== semesterDraft || data.academicYear !== cleanYear) {
            batch.update(d.ref, {
              semester: semesterDraft,
              academicYear: cleanYear,
              updatedAt: serverTimestamp(),
            });
            hasUpdates = true;
          }
        });

        if (hasUpdates) {
          await batch.commit();
          await onRefreshClasses();
        }
      }

      await onRefreshAcademicSettings();
      setSemesterFeedback(
        `Semester aktif disimpan: Semester ${semesterDraft} · TA ${cleanYear}.`
      );
      setTimeout(() => setSemesterFeedback(null), 4500);
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.WRITE, 'app_settings/academic');
    } finally {
      setSavingSemester(false);
    }
  };

  const handleSeedDemo = async () => {
    if (!profile?.uid) return;
    setSeeding(true);
    try {
      await seedSampleMathData(profile.uid);
      await onRefreshClasses();
      await loadDashboard();
    } finally {
      setSeeding(false);
    }
  };

  const today = new Date().toISOString().slice(0, 10);
  const todaySessions = recentSessions.filter((s) => s.date === today);
  const todayHadir = todaySessions.reduce((acc, s) => acc + (s.summary?.hadir || 0), 0);
  const todayTotal = todaySessions.reduce(
    (acc, s) =>
      acc +
      (s.summary?.hadir || 0) +
      (s.summary?.sakit || 0) +
      (s.summary?.izin || 0) +
      (s.summary?.alpa || 0),
    0
  );
  const todayAttendancePct =
    todayTotal > 0 ? Math.round((todayHadir / todayTotal) * 100) : null;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Ringkasan Administrasi Matematika
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {profile?.displayName ? `${profile.displayName} · ` : ''}
            Semester {academicSettings.activeSemester} · TA {academicSettings.academicYear}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {classes.length === 0 && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedDemo}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Database className="w-4 h-4" />
              <span>{seeding ? 'Menyiapkan Data...' : 'Muat Data Contoh'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('grades')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Award className="w-4 h-4" />
            <span>Kelola Nilai</span>
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Kelas Diampu</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {classes.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {totalStudents} siswa terdaftar
          </p>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Kehadiran Hari Ini</span>
            <CalendarCheck className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {todayAttendancePct !== null ? `${todayAttendancePct}%` : '—'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {todaySessions.length} sesi dicatat hari ini
          </p>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Jurnal Pembelajaran</span>
            <BookOpen className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {totalJournals}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Catatan pertemuan &amp; materi</p>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Komponen Penilaian</span>
            <FileSpreadsheet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {totalAssessments}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Formatif &amp; Sumatif (PPA 2025)
          </p>
        </div>
      </div>

      {/* Active Semester Settings Card */}
      <section className="glass-panel rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
              <CalendarRange className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Pengaturan Semester Aktif
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Semester Ganjil mencakup bulan Juli–Desember, sedangkan Semester Genap mencakup bulan Januari–Juni.
              </p>
            </div>
          </div>
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
            Aktif saat ini: Semester {academicSettings.activeSemester} · TA {academicSettings.academicYear}
          </p>
        </div>

        {semesterError && (
          <div className="px-3.5 py-2.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-200">
            {semesterError}
          </div>
        )}

        {semesterFeedback && (
          <div className="px-3.5 py-2.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{semesterFeedback}</span>
          </div>
        )}

        <form onSubmit={handleSaveAcademicSettings} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Semester Aktif
            </span>
            <div className="grid grid-cols-2 p-1 glass-track rounded-lg">
              {(['Ganjil', 'Genap'] as const).map((sem) => (
                <button
                  key={sem}
                  type="button"
                  onClick={() => setSemesterDraft(sem)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    semesterDraft === sem
                      ? 'glass-tab-active'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Semester {sem}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="active-academic-year"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Tahun Ajaran
            </label>
            <input
              id="active-academic-year"
              type="text"
              required
              minLength={4}
              maxLength={20}
              placeholder="2026/2027"
              value={academicYearDraft}
              onChange={(e) => setAcademicYearDraft(e.target.value)}
              className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-3 flex items-center pb-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={syncToClasses}
                onChange={(e) => setSyncToClasses(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>Terapkan ke semua kelas &amp; konfigurasi nilai</span>
            </label>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={savingSemester}
              className="w-full px-4 py-2 text-xs font-medium bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {savingSemester ? 'Menyimpan...' : 'Simpan Semester'}
            </button>
          </div>
        </form>
      </section>

      {/* App Identity Settings Card */}
      <section className="glass-panel rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Identitas Aplikasi
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Atur nama aplikasi dan logo melalui tautan URL gambar. Perubahan otomatis tampil di halaman login, sidebar, dan judul tab browser.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 px-3 py-2 glass-subtle border rounded-xl shrink-0">
            <AppLogo
              logoUrl={logoUrlDraft}
              appName={appNameDraft.trim() || 'MathDesk'}
              size="sm"
            />
            <div className="min-w-0">
              <span className="block text-xs font-bold font-display text-slate-900 dark:text-slate-100 truncate max-w-[160px]">
                {appNameDraft.trim() || 'MathDesk'}
              </span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Pratinjau langsung
              </span>
            </div>
          </div>
        </div>

        {identityError && (
          <div className="px-3.5 py-2.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-200">
            {identityError}
          </div>
        )}

        {identityFeedback && (
          <div className="px-3.5 py-2.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{identityFeedback}</span>
          </div>
        )}

        <form onSubmit={handleSaveAppIdentity} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label
              htmlFor="app-identity-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Nama Aplikasi
            </label>
            <input
              id="app-identity-name"
              type="text"
              required
              minLength={1}
              maxLength={FIELD_LIMITS.APP_NAME_MAX}
              placeholder="Contoh: MathDesk"
              value={appNameDraft}
              onChange={(e) => setAppNameDraft(e.target.value)}
              className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-5">
            <label
              htmlFor="app-identity-logo-url"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Link Logo (URL Gambar)
            </label>
            <input
              id="app-identity-logo-url"
              type="url"
              maxLength={FIELD_LIMITS.LOGO_URL_MAX}
              placeholder="https://contoh.com/logo.png (kosongkan untuk logo default)"
              value={logoUrlDraft}
              onChange={(e) => setLogoUrlDraft(e.target.value)}
              className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-3 flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetIdentityDraft}
              title="Kembalikan ke default MathDesk"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium glass-input border text-slate-700 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-slate-800/60 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Default</span>
            </button>
            <button
              type="submit"
              disabled={savingIdentity}
              className="flex-1 px-4 py-2 text-xs font-medium bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {savingIdentity ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </form>
      </section>

      {/* Overall Recap Export Panel (All Classes — Nilai & Absensi) */}
      <OverallExportPanel
        classes={classes}
        academicSettings={academicSettings}
        appName={appIdentity.appName}
      />

      {/* Monthly Attendance Trend Chart */}
      <MonthlyAttendanceChart
        sessions={allSessions}
        classes={classes}
        semester={semesterDraft}
        academicYear={
          academicYearDraft.trim().length >= 4
            ? academicYearDraft.trim()
            : academicSettings.academicYear
        }
        loading={loading}
        onNavigateAttendance={() => onNavigate('attendance')}
      />

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 glass-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Jurnal Pembelajaran Terbaru
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('journals')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              <span>Lihat Semua</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 bg-slate-200/55 dark:bg-slate-800/55 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : recentJournals.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Belum ada jurnal pembelajaran dicatat.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('journals')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                Buat Jurnal Pertama
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
              {recentJournals.map((j) => (
                <div key={j.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {j.className}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{j.date}</span>
                    <span aria-hidden="true">·</span>
                    <span>Jam {j.lessonHours}</span>
                  </div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    <MathText content={j.topic} />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{j.learningMethod}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 glass-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Aktivitas Absensi Terakhir
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              <span>Catat Absensi</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentSessions.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              Belum ada sesi absensi tersimpan.
            </p>
          ) : (
            <div className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
              {recentSessions.map((sess) => (
                <div
                  key={sess.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {sess.className} — Pertemuan {sess.meetingNumber}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {sess.date}
                    </p>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums shrink-0 text-right">
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      {sess.summary?.hadir || 0} H
                    </span>
                    {' · '}
                    <span>{(sess.summary?.sakit || 0) + (sess.summary?.izin || 0)} S/I</span>
                    {' · '}
                    <span
                      className={
                        sess.summary?.alpa ? 'text-red-700 dark:text-red-400 font-medium' : ''
                      }
                    >
                      {sess.summary?.alpa || 0} A
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
