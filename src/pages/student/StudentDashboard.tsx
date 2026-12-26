import {
  collection,
  collectionGroup,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { NavRoute } from '../../components/AppShell';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { MathText } from '../../lib/math';
import type {
  AttendanceRecord,
  Classroom,
  FinalGrade,
  LearningJournal,
  StudentAssessment,
  StudentAssessmentProgress,
} from '../../types/lms';

interface StudentDashboardProps {
  classes: Classroom[];
  onNavigate: (route: NavRoute) => void;
}

export function StudentDashboard({ classes, onNavigate }: StudentDashboardProps) {
  const { profile, effectiveClassId } = useAuth();
  const [journals, setJournals] = useState<LearningJournal[]>([]);
  const [assessments, setAssessments] = useState<StudentAssessment[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, StudentAssessmentProgress>>({});
  const [attendancePct, setAttendancePct] = useState<number | null>(null);
  const [finalGrade, setFinalGrade] = useState<FinalGrade | null>(null);
  const [loading, setLoading] = useState(true);

  const className =
    classes.find((c) => c.id === effectiveClassId)?.name || effectiveClassId || 'Belum ada kelas';

  useEffect(() => {
    const load = async () => {
      if (!effectiveClassId || !profile?.uid || !auth.currentUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [jSnap, recSnap, fgSnap, assSnap, progSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'learning_journals'),
              where('classId', '==', effectiveClassId),
              limit(6)
            )
          ),
          getDocs(
            query(
              collectionGroup(db, 'records'),
              where('studentUid', '==', profile.uid),
              limit(60)
            )
          ),
          getDocs(
            query(
              collection(db, 'final_grades'),
              where('studentUid', '==', profile.uid),
              limit(1)
            )
          ),
          getDocs(
            query(
              collection(db, 'student_assessments'),
              where('classIds', 'array-contains', effectiveClassId),
              where('isActive', '==', true),
              limit(50)
            )
          ),
          getDocs(
            query(
              collectionGroup(db, 'progress'),
              where('studentUid', '==', profile.uid),
              limit(100)
            )
          ),
        ]);
        if (!auth.currentUser) return;

        setJournals(
          jSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<LearningJournal, 'id'>) }))
            .sort((a, b) => b.date.localeCompare(a.date))
        );

        setAssessments(
          assSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<StudentAssessment, 'id'>) }))
            .sort((a, b) => (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31'))
        );

        const pMap: Record<string, StudentAssessmentProgress> = {};
        progSnap.docs.forEach((d) => {
          const data = d.data() as StudentAssessmentProgress;
          if (data.assessmentId) pMap[data.assessmentId] = data;
        });
        setProgressMap(pMap);

        const recs = recSnap.docs.map((d) => d.data() as AttendanceRecord);
        if (recs.length > 0) {
          const hadir = recs.filter((r) => r.status === 'Hadir').length;
          setAttendancePct(Math.round((hadir / recs.length) * 100));
        }

        if (!fgSnap.empty) {
          setFinalGrade({
            id: fgSnap.docs[0].id,
            ...(fgSnap.docs[0].data() as Omit<FinalGrade, 'id'>),
          });
        }
      } catch (error) {
        if (!auth.currentUser) return;
        handleFirestoreError(error, OperationType.LIST, 'student_dashboard');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [effectiveClassId, profile?.uid]);

  const assessmentStats = useMemo(() => {
    const total = assessments.length;
    const completed = assessments.filter((a) => progressMap[a.id]?.status === 'completed').length;
    const opened = assessments.filter(
      (a) => progressMap[a.id] && progressMap[a.id]?.status !== 'completed'
    ).length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, opened, pct };
  }, [assessments, progressMap]);

  const handleOpenAssessment = async (item: StudentAssessment) => {
    if (!profile?.uid || !effectiveClassId || !auth.currentUser) return;
    const existing = progressMap[item.id];
    const docRef = doc(db, 'student_assessments', item.id, 'progress', profile.uid);
    try {
      if (!existing) {
        const next: StudentAssessmentProgress = {
          assessmentId: item.id,
          studentUid: profile.uid,
          studentName: profile.displayName || 'Siswa',
          classId: effectiveClassId,
          status: 'opened',
          openCount: 1,
        };
        setProgressMap((prev) => ({ ...prev, [item.id]: next }));
        await setDoc(docRef, {
          ...next,
          lastOpenedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const nextCount = Math.min(1000, (existing.openCount || 0) + 1);
        setProgressMap((prev) => ({
          ...prev,
          [item.id]: { ...existing, openCount: nextCount },
        }));
        await updateDoc(docRef, {
          openCount: nextCount,
          lastOpenedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `student_assessments/${item.id}/progress/${profile.uid}`
      );
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
          Halo, {profile?.displayName}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Kelas {className} · Ringkasan kehadiran, materi jurnal, dan nilai matematika Anda.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Asesmen Aktif</span>
            <ClipboardCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {assessmentStats.completed} / {assessmentStats.total}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('assessments')}
            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
          >
            {assessmentStats.total > 0 ? `${assessmentStats.pct}% selesai · Buka` : 'Lihat Asesmen'}
          </button>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Kehadiran Pribadi</span>
            <CalendarCheck className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {attendancePct !== null ? `${attendancePct}%` : '—'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
          >
            Lihat Riwayat
          </button>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Jurnal Materi Kelas</span>
            <BookOpen className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {journals.length}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('journals')}
            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
          >
            Buka Jurnal Materi
          </button>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Nilai Akhir Sementara</span>
            <Award className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {finalGrade ? `${finalGrade.finalScore} (${finalGrade.predicate})` : '—'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('grades')}
            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
          >
            Rincian Nilai
          </button>
        </div>
      </div>

      {/* Active Assessments Section on Student Dashboard */}
      <section className="glass-panel rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Asesmen Aktif untuk Anda
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {assessmentStats.total > 0
                ? `${assessmentStats.completed} selesai · ${assessmentStats.opened} dibuka · ${assessmentStats.total - assessmentStats.completed - assessmentStats.opened} belum dibuka (${assessmentStats.pct}%)`
                : 'Belum ada asesmen aktif dari guru saat ini'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('assessments')}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
          >
            <span>Lihat Semua Asesmen</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading ? (
          <div className="h-20 bg-slate-200/55 dark:bg-slate-800/55 rounded-lg animate-pulse" />
        ) : assessments.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-3">
            Guru belum mengaktifkan asesmen baru untuk kelas {className}.
          </p>
        ) : (
          <div className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
            {assessments.slice(0, 4).map((item) => {
              const prog = progressMap[item.id];
              const isCompleted = prog?.status === 'completed';
              return (
                <div
                  key={item.id}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-sm text-slate-900 dark:text-slate-100">
                        {item.title}
                      </span>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-blue-600/10 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300">
                        {item.category}
                      </span>
                      {isCompleted && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Selesai
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {item.dueDate ? `Tenggat: ${item.dueDate} · ` : ''}
                      Dibuka {prog?.openCount || 0}×
                    </p>
                  </div>

                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => handleOpenAssessment(item)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Kerjakan</span>
                  </a>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="glass-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Ringkasan Nilai Komponen
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('grades')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
            >
              <span>Detail Nilai</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="h-24 bg-slate-200/55 dark:bg-slate-800/55 rounded-lg animate-pulse" />
          ) : !finalGrade ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
              Belum ada rekap nilai yang dipublikasikan untuk Anda.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-4 pt-1">
              <div className="p-3.5 rounded-lg glass-subtle border border-slate-300/45 dark:border-slate-700/45">
                <p className="text-xs text-slate-500 dark:text-slate-400">Asesmen Awal</p>
                <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {finalGrade.averages?.awal || '—'}
                </p>
              </div>
              <div className="p-3.5 rounded-lg glass-subtle border border-slate-300/45 dark:border-slate-700/45">
                <p className="text-xs text-slate-500 dark:text-slate-400">Asesmen Formatif</p>
                <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {finalGrade.averages?.formatif ||
                    finalGrade.averages?.kuis ||
                    finalGrade.averages?.tugas ||
                    '—'}
                </p>
              </div>
              <div className="p-3.5 rounded-lg glass-subtle border border-slate-300/45 dark:border-slate-700/45">
                <p className="text-xs text-slate-500 dark:text-slate-400">Sumatif LM</p>
                <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {finalGrade.averages?.pts ?? 0}
                </p>
              </div>
              <div className="p-3.5 rounded-lg glass-subtle border border-slate-300/45 dark:border-slate-700/45">
                <p className="text-xs text-slate-500 dark:text-slate-400">Sumatif AS</p>
                <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                  {finalGrade.averages?.pas ?? 0}
                </p>
              </div>
            </div>
          )}
        </section>

        <section className="glass-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Materi Pembelajaran Terakhir
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('journals')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
            >
              <span>Lihat Jurnal</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {journals.length === 0 ? (
            <div className="py-4 text-center text-sm text-slate-500 dark:text-slate-400">
              <BookOpen className="w-6 h-6 text-slate-300 dark:text-slate-600 mx-auto mb-1" />
              Belum ada materi jurnal untuk kelas ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
              {journals.map((j) => (
                <div key={j.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {j.date} · Jam {j.lessonHours}
                  </p>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    <MathText content={j.topic} />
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
