import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { Calendar, CheckCircle2, ClipboardCheck, Clock, ExternalLink, Eye, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { normalizeStudentsByName } from '../../lib/studentOrder';
import type { Classroom, ClassStudent, StudentAssessment, StudentAssessmentProgress } from '../../types/lms';

interface HomeroomAssessmentsPageProps {
  classes: Classroom[];
}

export function HomeroomAssessmentsPage({ classes }: HomeroomAssessmentsPageProps) {
  const { effectiveClassId } = useAuth();
  const [assessments, setAssessments] = useState<StudentAssessment[]>([]);
  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [progressByAssessment, setProgressByAssessment] = useState<
    Record<string, StudentAssessmentProgress[]>
  >({});
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [detailTarget, setDetailTarget] = useState<StudentAssessment | null>(null);

  const className = classes.find((c) => c.id === effectiveClassId)?.name || 'Kelas Perwalian';

  useEffect(() => {
    const load = async () => {
      if (!effectiveClassId || !auth.currentUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [stSnap, assSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'classes', effectiveClassId, 'students'),
              orderBy('absenNumber', 'asc'),
              limit(100)
            )
          ),
          getDocs(
            query(
              collection(db, 'student_assessments'),
              where('classIds', 'array-contains', effectiveClassId),
              limit(100)
            )
          ),
        ]);
        if (!auth.currentUser) return;

        const loadedStudents = normalizeStudentsByName(stSnap.docs.map((d) => d.data() as ClassStudent));
        const loadedAssessments = assSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<StudentAssessment, 'id'>) }))
          .sort((a, b) => {
            if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
            const aDue = a.dueDate || '9999-12-31';
            const bDue = b.dueDate || '9999-12-31';
            return aDue.localeCompare(bDue);
          });

        setStudents(loadedStudents);
        setAssessments(loadedAssessments);

        const progressEntries = await Promise.all(
          loadedAssessments.map(async (item) => {
            const pSnap = await getDocs(
              query(
                collection(db, 'student_assessments', item.id, 'progress'),
                where('classId', '==', effectiveClassId),
                limit(100)
              )
            );
            return [
              item.id,
              pSnap.docs.map((d) => d.data() as StudentAssessmentProgress),
            ] as const;
          })
        );
        if (!auth.currentUser) return;
        const map: Record<string, StudentAssessmentProgress[]> = {};
        progressEntries.forEach(([id, list]) => {
          map[id] = list;
        });
        setProgressByAssessment(map);
      } catch (error) {
        if (!auth.currentUser) return;
        handleFirestoreError(error, OperationType.LIST, 'student_assessments');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [effectiveClassId]);

  const stats = useMemo(() => {
    const activeCount = assessments.filter((a) => a.isActive).length;
    const totalPossible = assessments.length * students.length;
    let totalCompleted = 0;
    assessments.forEach((a) => {
      const list = progressByAssessment[a.id] || [];
      totalCompleted += list.filter((p) => p.status === 'completed').length;
    });
    return {
      total: assessments.length,
      active: activeCount,
      inactive: assessments.length - activeCount,
      completionPct: totalPossible > 0 ? Math.round((totalCompleted / totalPossible) * 100) : 0,
    };
  }, [assessments, students.length, progressByAssessment]);

  const filtered = assessments.filter((a) => {
    if (statusFilter === 'active') return a.isActive;
    if (statusFilter === 'inactive') return !a.isActive;
    return true;
  });

  const detailProgressMap = useMemo(() => {
    const map = new Map<string, StudentAssessmentProgress>();
    if (detailTarget) {
      (progressByAssessment[detailTarget.id] || []).forEach((p) => map.set(p.studentUid, p));
    }
    return map;
  }, [detailTarget, progressByAssessment]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100">
            Asesmen Siswa — {className}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Pantau daftar asesmen dan progres pengerjaan siswa di kelas perwalian Anda (read-only).
          </p>
        </div>

        <div className="inline-flex p-1 glass-track rounded-lg self-start">
          {([
            { id: 'all', label: `Semua (${stats.total})` },
            { id: 'active', label: `Aktif (${stats.active})` },
            { id: 'inactive', label: `Nonaktif (${stats.inactive})` },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'glass-tab-active'
                  : 'text-slate-600 dark:text-slate-400 hover:text-navy-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Asesmen</p>
          <p className="text-2xl font-bold text-navy-900 dark:text-slate-100 tabular-nums">
            {loading ? '—' : stats.total}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Aktif</p>
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {loading ? '—' : stats.active}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Nonaktif</p>
          <p className="text-2xl font-bold text-slate-600 dark:text-slate-300 tabular-nums">
            {loading ? '—' : stats.inactive}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Rata-Rata Selesai
          </p>
          <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums">
            {loading ? '—' : `${stats.completionPct}%`}
          </p>
        </div>
      </div>

      {/* Assessment Cards */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 glass-panel rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-panel rounded-xl p-10 text-center space-y-2">
          <ClipboardCheck className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Belum ada asesmen yang diberikan untuk kelas {className}.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const pList = progressByAssessment[item.id] || [];
            const completed = pList.filter((p) => p.status === 'completed').length;
            const opened = pList.filter((p) => p.status === 'opened').length;
            const pct = students.length > 0 ? Math.round((completed / students.length) * 100) : 0;

            return (
              <div key={item.id} className="glass-panel rounded-xl p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium px-2 py-0.5 rounded bg-amber-500/12 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300">
                      {item.category}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        item.isActive
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {item.isActive ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>

                  <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
                    {item.title}
                  </h2>

                  {item.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                      {item.description}
                    </p>
                  )}

                  {item.dueDate && (
                    <p className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Batas: {item.dueDate}</span>
                    </p>
                  )}
                </div>

                <div className="space-y-3 pt-3 border-t border-slate-300/45 dark:border-slate-700/45">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-400 tabular-nums">
                        {completed} selesai · {opened} dibuka · {Math.max(0, students.length - completed - opened)} belum
                      </span>
                      <span className="font-semibold text-navy-900 dark:text-slate-100 tabular-nums">
                        {pct}%
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-200/60 dark:bg-slate-800/60 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Buka Tautan</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setDetailTarget(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-navy-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Detail Progres</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Progress Detail Modal */}
      {detailTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 glass-scrim"
        >
          <div className="w-full max-w-lg glass-modal rounded-2xl p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between gap-3 border-b border-slate-300/45 dark:border-slate-700/45 pb-3">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-navy-900 dark:text-slate-100 truncate">
                  Progres Kelas {className}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {detailTarget.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                aria-label="Tutup modal"
                className="p-1 text-slate-400 hover:text-navy-700 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 divide-y divide-slate-300/45 dark:divide-slate-700/45">
              {students.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  Belum ada siswa terdaftar di kelas ini.
                </p>
              ) : (
                students.map((st) => {
                  const prog = detailProgressMap.get(st.uid);
                  const isDone = prog?.status === 'completed';
                  const isOpened = prog?.status === 'opened';
                  return (
                    <div key={st.uid} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-navy-900 dark:text-slate-100 truncate">
                          {st.absenNumber}. {st.displayName}
                        </p>
                        {prog && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            Dibuka {prog.openCount}x
                          </p>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                          isDone
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : isOpened
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isDone ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Selesai</span>
                          </>
                        ) : isOpened ? (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            <span>Dibuka</span>
                          </>
                        ) : (
                          <span>Belum</span>
                        )}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
