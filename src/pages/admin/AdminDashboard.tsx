import {
  collection,
  getCountFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck,
  Database,
  FileSpreadsheet,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { NavRoute } from '../../components/AppShell';
import { MonthlyAttendanceChart } from '../../components/MonthlyAttendanceChart';
import { OverallExportPanel } from '../../components/OverallExportPanel';
import { useAuth } from '../../contexts/AuthContext';
import { seedSampleMathData } from '../../lib/demoSeed';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { MathText } from '../../lib/math';
import type {
  AcademicSettings,
  AppIdentity,
  AttendanceSession,
  Classroom,
  LearningJournal,
} from '../../types/lms';

interface AdminDashboardProps {
  classes: Classroom[];
  academicSettings: AcademicSettings;
  appIdentity: AppIdentity;
  onRefreshClasses: () => Promise<void>;
  onNavigate: (route: NavRoute) => void;
}

export function AdminDashboard({
  classes,
  academicSettings,
  appIdentity,
  onRefreshClasses,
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
        semester={academicSettings.activeSemester}
        academicYear={academicSettings.academicYear}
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
