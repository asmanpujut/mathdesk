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
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  RotateCcw,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import type { StudentAssessment, StudentAssessmentProgress } from '../../types/lms';

type FilterStatus = 'all' | 'todo' | 'opened' | 'completed';

export function StudentAssessmentsPage() {
  const { profile, effectiveClassId } = useAuth();
  const [assessments, setAssessments] = useState<StudentAssessment[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, StudentAssessmentProgress>>({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!effectiveClassId || !profile?.uid || !auth.currentUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [assSnap, progSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'student_assessments'),
            where('classIds', 'array-contains', effectiveClassId),
            where('isActive', '==', true),
            limit(100)
          )
        ),
        getDocs(
          query(
            collectionGroup(db, 'progress'),
            where('studentUid', '==', profile.uid),
            limit(200)
          )
        ),
      ]);
      if (!auth.currentUser) return;

      const list = assSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<StudentAssessment, 'id'>) }))
        .sort((a, b) => {
          const aDue = a.dueDate || '9999-12-31';
          const bDue = b.dueDate || '9999-12-31';
          return aDue.localeCompare(bDue);
        });
      setAssessments(list);

      const map: Record<string, StudentAssessmentProgress> = {};
      progSnap.docs.forEach((d) => {
        const data = d.data() as StudentAssessmentProgress;
        if (data.assessmentId) map[data.assessmentId] = data;
      });
      setProgressMap(map);
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, 'student_assessments');
    } finally {
      setLoading(false);
    }
  }, [effectiveClassId, profile?.uid]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const recordOpen = async (item: StudentAssessment) => {
    if (!profile?.uid || !effectiveClassId || !auth.currentUser) return;
    const existing = progressMap[item.id];
    const docRef = doc(db, 'student_assessments', item.id, 'progress', profile.uid);
    try {
      if (!existing) {
        const nextProg: StudentAssessmentProgress = {
          assessmentId: item.id,
          studentUid: profile.uid,
          studentName: profile.displayName || 'Siswa',
          classId: effectiveClassId,
          status: 'opened',
          openCount: 1,
        };
        setProgressMap((prev) => ({ ...prev, [item.id]: nextProg }));
        await setDoc(docRef, {
          ...nextProg,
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

  const toggleCompleted = async (item: StudentAssessment) => {
    if (!profile?.uid || !effectiveClassId || !auth.currentUser || updatingId) return;
    setUpdatingId(item.id);
    const existing = progressMap[item.id];
    const nextStatus: 'opened' | 'completed' =
      existing?.status === 'completed' ? 'opened' : 'completed';
    const docRef = doc(db, 'student_assessments', item.id, 'progress', profile.uid);

    try {
      if (!existing) {
        const nextProg: StudentAssessmentProgress = {
          assessmentId: item.id,
          studentUid: profile.uid,
          studentName: profile.displayName || 'Siswa',
          classId: effectiveClassId,
          status: nextStatus,
          openCount: 0,
        };
        await setDoc(docRef, {
          ...nextProg,
          completedAt: nextStatus === 'completed' ? serverTimestamp() : null,
          updatedAt: serverTimestamp(),
        });
        setProgressMap((prev) => ({ ...prev, [item.id]: nextProg }));
      } else {
        await updateDoc(docRef, {
          status: nextStatus,
          completedAt: nextStatus === 'completed' ? serverTimestamp() : null,
          updatedAt: serverTimestamp(),
        });
        setProgressMap((prev) => ({
          ...prev,
          [item.id]: { ...existing, status: nextStatus },
        }));
      }
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `student_assessments/${item.id}/progress/${profile.uid}`
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const stats = useMemo(() => {
    let completed = 0;
    let opened = 0;
    let todo = 0;
    assessments.forEach((a) => {
      const p = progressMap[a.id];
      if (p?.status === 'completed') completed += 1;
      else if (p) opened += 1;
      else todo += 1;
    });
    const total = assessments.length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, opened, todo, pct };
  }, [assessments, progressMap]);

  const filtered = useMemo(() => {
    return assessments.filter((a) => {
      const p = progressMap[a.id];
      if (filter === 'completed') return p?.status === 'completed';
      if (filter === 'opened') return Boolean(p) && p?.status !== 'completed';
      if (filter === 'todo') return !p;
      return true;
    });
  }, [assessments, progressMap, filter]);

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
          Daftar Asesmen Aktif
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Akses tautan asesmen dari guru, kerjakan sesuai tenggat waktu, dan pantau statistik penyelesaian Anda.
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Aktif</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {stats.total}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Belum Dibuka</p>
          <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums">
            {stats.todo}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Sudah Dibuka</p>
          <p className="text-2xl font-bold text-blue-700 dark:text-blue-400 tabular-nums">
            {stats.opened}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Selesai</p>
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {stats.completed}
          </p>
        </div>
      </div>

      {/* Completion Progress Bar */}
      <div className="glass-panel rounded-xl p-5 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            Progres Penyelesaian Asesmen
          </span>
          <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {stats.pct}% ({stats.completed} / {stats.total})
          </span>
        </div>
        <div className="w-full h-2.5 bg-slate-200/70 dark:bg-slate-800/70 rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-600 dark:bg-emerald-500 rounded-full transition-all duration-300"
            style={{ width: `${stats.pct}%` }}
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="inline-flex flex-wrap p-1 glass-track rounded-lg">
        {(
          [
            ['all', `Semua (${stats.total})`],
            ['todo', `Belum (${stats.todo})`],
            ['opened', `Dibuka (${stats.opened})`],
            ['completed', `Selesai (${stats.completed})`],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setFilter(val)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
              filter === val
                ? 'glass-tab-active'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Assessment Cards */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 glass-panel rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-panel rounded-xl p-12 text-center space-y-2">
          <ClipboardCheck className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {assessments.length === 0
              ? 'Belum ada asesmen aktif yang diberikan untuk kelas Anda.'
              : 'Tidak ada asesmen dalam kategori filter ini.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filtered.map((item) => {
            const prog = progressMap[item.id];
            const isCompleted = prog?.status === 'completed';
            const isOpened = Boolean(prog) && !isCompleted;
            const isOverdue = Boolean(item.dueDate && item.dueDate < today && !isCompleted);

            return (
              <article
                key={item.id}
                className="glass-panel rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-blue-600/12 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300">
                      {item.category}
                    </span>
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                        isCompleted
                          ? 'bg-emerald-600/12 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                          : isOpened
                          ? 'bg-blue-600/10 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                          : 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {isCompleted ? 'Selesai' : isOpened ? 'Sudah Dibuka' : 'Belum Dikerjakan'}
                    </span>
                    {isOverdue && (
                      <span className="text-[11px] font-medium text-red-700 dark:text-red-400">
                        Melewati tenggat
                      </span>
                    )}
                  </div>

                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </h2>

                  {item.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums pt-0.5">
                    {item.dueDate && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        Tenggat: {item.dueDate}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      Dibuka {prog?.openCount || 0}×
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={updatingId === item.id}
                    onClick={() => toggleCompleted(item)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap disabled:opacity-60 ${
                      isCompleted
                        ? 'glass-input border text-slate-700 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-slate-800/60'
                        : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    }`}
                  >
                    {isCompleted ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Batalkan Selesai</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Tandai Selesai</span>
                      </>
                    )}
                  </button>

                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => recordOpen(item)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Kerjakan</span>
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
