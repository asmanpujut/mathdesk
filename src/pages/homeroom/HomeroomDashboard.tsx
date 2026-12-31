import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { AlertTriangle, ArrowRight, Award, CalendarCheck, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { NavRoute } from '../../components/AppShell';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { normalizeStudentsByName } from '../../lib/studentOrder';
import type {
  AttendanceRecord,
  Classroom,
  ClassStudent,
  FinalGrade,
  GradeConfig,
} from '../../types/lms';

interface HomeroomDashboardProps {
  classes: Classroom[];
  onNavigate: (route: NavRoute) => void;
}

export function HomeroomDashboard({ classes, onNavigate }: HomeroomDashboardProps) {
  const { effectiveClassId } = useAuth();
  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [finalGrades, setFinalGrades] = useState<FinalGrade[]>([]);
  const [kkm, setKkm] = useState(75);
  const [loading, setLoading] = useState(true);

  const className =
    classes.find((c) => c.id === effectiveClassId)?.name || effectiveClassId || 'Kelas Perwalian';

  useEffect(() => {
    const load = async () => {
      if (!effectiveClassId || !auth.currentUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [stSnap, recSnap, fgSnap, cfgSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'classes', effectiveClassId, 'students'),
              orderBy('absenNumber', 'asc'),
              limit(100)
            )
          ),
          getDocs(
            query(
              collectionGroup(db, 'records'),
              where('classId', '==', effectiveClassId),
              limit(300)
            )
          ),
          getDocs(
            query(collection(db, 'final_grades'), where('classId', '==', effectiveClassId), limit(100))
          ),
          getDoc(doc(db, 'grade_configs', effectiveClassId)),
        ]);
        if (!auth.currentUser) return;

        setStudents(normalizeStudentsByName(stSnap.docs.map((d) => d.data() as ClassStudent)));
        setRecords(recSnap.docs.map((d) => d.data() as AttendanceRecord));
        setFinalGrades(
          fgSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FinalGrade, 'id'>) }))
        );

        if (cfgSnap.exists()) {
          setKkm((cfgSnap.data() as GradeConfig).kkm ?? 66);
        }
      } catch (error) {
        if (!auth.currentUser) return;
        handleFirestoreError(error, OperationType.LIST, 'homeroom_dashboard');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [effectiveClassId]);

  const totalHadir = records.filter((r) => r.status === 'Hadir').length;
  const classAttendancePct =
    records.length > 0 ? Math.round((totalHadir / records.length) * 100) : 100;

  const avgClassScore =
    finalGrades.length > 0
      ? Math.round(
          (finalGrades.reduce((a, b) => a + b.finalScore, 0) / finalGrades.length) * 100
        ) / 100
      : 0;

  // Siswa yang perlu perhatian khusus (Alpa >= 2, kehadiran < 85%, atau nilai akhir < KKM)
  const finalMap = new Map(finalGrades.map((fg) => [fg.studentUid, fg]));
  const attentionList = students
    .map((st) => {
      const stRecs = records.filter((r) => r.studentUid === st.uid);
      const alpaCount = stRecs.filter((r) => r.status === 'Alpa').length;
      const hadirCount = stRecs.filter((r) => r.status === 'Hadir').length;
      const attPct = stRecs.length > 0 ? Math.round((hadirCount / stRecs.length) * 100) : 100;
      const fg = finalMap.get(st.uid);
      const score = fg?.finalScore ?? null;
      const reasons: string[] = [];
      if (alpaCount >= 2) reasons.push(`${alpaCount}× Alpa`);
      if (stRecs.length > 0 && attPct < 85) reasons.push(`Kehadiran ${attPct}%`);
      if (score !== null && score < kkm) reasons.push(`Nilai ${score} (Belum Tuntas KKTP ${kkm})`);
      return { student: st, reasons, attPct, score };
    })
    .filter((item) => item.reasons.length > 0);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100">
          Dashboard Wali Kelas — {className}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Pemantauan read-only kehadiran, jurnal pembelajaran matematika, dan capaian nilai siswa perwalian.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Siswa Perwalian</span>
            <Users className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <p className="text-2xl font-bold text-navy-900 dark:text-slate-100 tabular-nums">{students.length}</p>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Rata-Rata Kehadiran</span>
            <CalendarCheck className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <p className="text-2xl font-bold text-navy-900 dark:text-slate-100 tabular-nums">{classAttendancePct}%</p>
        </div>

        <div className="glass-panel rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Rata-Rata Nilai Akhir</span>
            <Award className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <p className="text-2xl font-bold text-navy-900 dark:text-slate-100 tabular-nums">{avgClassScore}</p>
        </div>
      </div>

      {/* Siswa Perlu Perhatian Khusus */}
      <section className="glass-panel rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
              Siswa Perlu Perhatian Khusus ({attentionList.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('grades')}
            className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline"
          >
            <span>Lihat Rekap Lengkap</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading ? (
          <div className="h-20 bg-slate-200/55 dark:bg-slate-800/55 rounded-lg animate-pulse" />
        ) : attentionList.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
            Seluruh siswa perwalian saat ini berada pada kehadiran dan nilai yang baik.
          </p>
        ) : (
          <div className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
            {attentionList.map((item) => (
              <div
                key={item.student.uid}
                className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <p className="text-sm font-medium text-navy-900 dark:text-slate-100">
                    {item.student.absenNumber}. {item.student.displayName}
                  </p>
                  <p className="text-xs text-red-700 dark:text-red-400">{item.reasons.join(' · ')}</p>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Kehadiran {item.attPct}% · Nilai {item.score ?? '—'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
