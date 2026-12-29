import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  FolderOpen,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { NavRoute } from '../../components/AppShell';
import { MonthlyAttendanceChart } from '../../components/MonthlyAttendanceChart';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { MathText } from '../../lib/math';
import type {
  AcademicSettings,
  AdminDocument,
  AttendanceSession,
  Classroom,
  LearningJournal,
} from '../../types/lms';

interface PrincipalDashboardProps {
  classes: Classroom[];
  academicSettings: AcademicSettings;
  role?: 'kepala_sekolah' | 'waka_kurikulum';
  onNavigate: (route: NavRoute) => void;
}

export function PrincipalDashboard({
  classes,
  academicSettings,
  role = 'kepala_sekolah',
  onNavigate,
}: PrincipalDashboardProps) {
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [journals, setJournals] = useState<LearningJournal[]>([]);
  const [documents, setDocuments] = useState<AdminDocument[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!auth.currentUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [sessSnap, journalSnap, docSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'attendance_sessions'),
              orderBy('date', 'desc'),
              limit(200)
            )
          ),
          getDocs(
            query(
              collection(db, 'learning_journals'),
              orderBy('date', 'desc'),
              limit(100)
            )
          ),
          getDocs(
            query(
              collection(db, 'admin_documents'),
              orderBy('updatedAt', 'desc'),
              limit(200)
            )
          ),
        ]);
        if (!auth.currentUser) return;
        setSessions(
          sessSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AttendanceSession, 'id'>),
          }))
        );
        setJournals(
          journalSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<LearningJournal, 'id'>),
          }))
        );
        setDocuments(
          docSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminDocument, 'id'>),
          }))
        );
      } catch (error) {
        if (!auth.currentUser) return;
        handleFirestoreError(error, OperationType.LIST, 'principal_dashboard');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const totalStudents = useMemo(
    () => classes.reduce((sum, c) => sum + (c.studentCount || 0), 0),
    [classes]
  );

  const todayStr = new Date().toISOString().slice(0, 10);

  const attendanceStats = useMemo(() => {
    const todaySessions = sessions.filter((s) => s.date === todayStr);
    const target = todaySessions.length > 0 ? todaySessions : sessions;
    let h = 0;
    let total = 0;
    target.forEach((s) => {
      const sum = s.summary;
      if (!sum) return;
      h += sum.hadir || 0;
      total += (sum.hadir || 0) + (sum.sakit || 0) + (sum.izin || 0) + (sum.alpa || 0);
    });
    return {
      isToday: todaySessions.length > 0,
      pct: total > 0 ? Math.round((h / total) * 100) : null,
      sessionCount: target.length,
    };
  }, [sessions, todayStr]);

  const latestJournals = journals.slice(0, 4);
  const latestSessions = sessions.slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Ringkasan Pemantauan Sekolah
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Akses read-only {role === 'waka_kurikulum' ? 'Waka Kurikulum' : 'Kepala Sekolah'} · Semester{' '}
            {academicSettings.activeSemester} · TA {academicSettings.academicYear}
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Kelas &amp; Siswa
            </span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {classes.length} Kelas
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {totalStudents} siswa terdaftar
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          className="text-left glass-panel rounded-xl p-5 space-y-2 hover:bg-white/75 dark:hover:bg-slate-900/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {attendanceStats.isToday ? 'Kehadiran Hari Ini' : 'Rata-rata Kehadiran'}
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
              <CalendarCheck className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {loading ? '—' : attendanceStats.pct !== null ? `${attendanceStats.pct}%` : '—'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Dari {attendanceStats.sessionCount} sesi{' '}
            {attendanceStats.isToday ? 'hari ini' : 'tercatat'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('journals')}
          className="text-left glass-panel rounded-xl p-5 space-y-2 hover:bg-white/75 dark:hover:bg-slate-900/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Jurnal Kelas
            </span>
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {loading ? '—' : journals.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Catatan pertemuan tercatat
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('documents')}
          className="text-left glass-panel rounded-xl p-5 space-y-2 hover:bg-white/75 dark:hover:bg-slate-900/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Berkas Administrasi Guru
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center">
              <FolderOpen className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {loading ? '—' : documents.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tautan perangkat Google Drive
          </p>
        </button>
      </div>

      {/* Monthly Attendance Trend */}
      <MonthlyAttendanceChart
        sessions={sessions}
        classes={classes}
        semester={academicSettings.activeSemester}
        academicYear={academicSettings.academicYear}
        loading={loading}
        onNavigateAttendance={() => onNavigate('attendance')}
      />

      {/* Latest Journals & Sessions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Jurnal Kelas Terbaru
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('journals')}
              className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
            >
              <span>Lihat Semua</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-14 bg-slate-200/55 dark:bg-slate-800/55 rounded-lg animate-pulse"
                />
              ))}
            </div>
          ) : latestJournals.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              Belum ada jurnal pembelajaran tercatat.
            </p>
          ) : (
            <div className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
              {latestJournals.map((j) => (
                <div key={j.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {j.className}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{j.date}</span>
                    <span aria-hidden="true">·</span>
                    <span>Jam {j.lessonHours}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 line-clamp-2">
                    <MathText content={j.topic} />
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Sesi Absensi Terbaru
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
            >
              <span>Lihat Rekap</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-12 bg-slate-200/55 dark:bg-slate-800/55 rounded-lg animate-pulse"
                />
              ))}
            </div>
          ) : latestSessions.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              Belum ada sesi absensi tercatat.
            </p>
          ) : (
            <div className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
              {latestSessions.map((s) => {
                const h = s.summary?.hadir || 0;
                const sk = s.summary?.sakit || 0;
                const iz = s.summary?.izin || 0;
                const al = s.summary?.alpa || 0;
                const tot = h + sk + iz + al;
                const pct = tot > 0 ? Math.round((h / tot) * 100) : 0;
                return (
                  <div
                    key={s.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {s.className} · Pertemuan {s.meetingNumber}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {s.date} · H:{h} S:{sk} I:{iz} A:{al}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-semibold tabular-nums shrink-0 ${
                        pct < 85
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {pct}%
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
