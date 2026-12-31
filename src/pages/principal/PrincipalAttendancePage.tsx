import {
  collection,
  collectionGroup,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { CalendarCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AttendanceRecapPanel } from '../../components/AttendanceRecapPanel';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { normalizeStudentsByName } from '../../lib/studentOrder';
import type {
  AcademicSettings,
  AttendanceRecord,
  AttendanceSession,
  Classroom,
  ClassStudent,
} from '../../types/lms';

interface PrincipalAttendancePageProps {
  classes: Classroom[];
  academicSettings?: AcademicSettings;
  appName?: string;
  headingPrefix?: string;
  subtitle?: string;
}

export function PrincipalAttendancePage({
  classes,
  academicSettings,
  appName = 'MathDesk',
  headingPrefix = 'Rekap Absensi',
  subtitle = 'Pemantauan kehadiran siswa di seluruh kelas (read-only).',
}: PrincipalAttendancePageProps) {
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');
  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!selectedClassId && classes.length > 0) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  const activeClass = classes.find((c) => c.id === selectedClassId);
  const className = activeClass?.name || 'Semua Kelas';

  useEffect(() => {
    const load = async () => {
      if (!selectedClassId || !auth.currentUser) {
        setStudents([]);
        setRecords([]);
        setSessions([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [stSnap, recSnap, sessSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'classes', selectedClassId, 'students'),
              orderBy('absenNumber', 'asc'),
              limit(100)
            )
          ),
          getDocs(
            query(
              collectionGroup(db, 'records'),
              where('classId', '==', selectedClassId),
              limit(1000)
            )
          ),
          getDocs(
            query(
              collection(db, 'attendance_sessions'),
              where('classId', '==', selectedClassId),
              limit(150)
            )
          ),
        ]);
        if (!auth.currentUser) return;
        setStudents(normalizeStudentsByName(stSnap.docs.map((d) => d.data() as ClassStudent)));
        setRecords(recSnap.docs.map((d) => d.data() as AttendanceRecord));
        setSessions(
          sessSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceSession, 'id'>) }))
            .sort((a, b) => b.date.localeCompare(a.date))
        );
      } catch (error) {
        if (!auth.currentUser) return;
        handleFirestoreError(error, OperationType.LIST, 'records');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [selectedClassId]);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100">
            {headingPrefix} — {className}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {subtitle}
          </p>
        </div>

        <select
          aria-label="Pilih kelas"
          value={selectedClassId}
          onChange={(e) => setSelectedClassId(e.target.value)}
          className="px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg font-medium"
        >
          {classes.length === 0 ? (
            <option value="">Belum ada kelas</option>
          ) : (
            classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} ({cls.studentCount} siswa)
              </option>
            ))
          )}
        </select>
      </div>

      {classes.length === 0 && !loading ? (
        <div className="glass-panel rounded-xl p-10 text-center space-y-2">
          <CalendarCheck className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Belum ada kelas terdaftar di sistem.
          </p>
        </div>
      ) : (
        <AttendanceRecapPanel
          className={className}
          students={students}
          sessions={sessions}
          records={records}
          academicSettings={academicSettings}
          appName={appName}
          loading={loading}
        />
      )}

      {/* Recent Sessions History */}
      {!loading && sessions.length > 0 && (
        <div className="no-print glass-panel rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-300/45 dark:border-slate-700/45">
            <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
              Riwayat Sesi Pertemuan — {className}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Tanggal</th>
                  <th className="py-2.5 px-4">Pertemuan</th>
                  <th className="py-2.5 px-4">Ringkasan Materi</th>
                  <th className="py-2.5 px-4 text-right">H</th>
                  <th className="py-2.5 px-4 text-right">S</th>
                  <th className="py-2.5 px-4 text-right">I</th>
                  <th className="py-2.5 px-4 text-right">A</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-white/45 dark:hover:bg-slate-800/35">
                    <td className="py-2.5 px-4 tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {s.date}
                    </td>
                    <td className="py-2.5 px-4 tabular-nums text-navy-900 dark:text-slate-100 whitespace-nowrap">
                      Ke-{s.meetingNumber}
                    </td>
                    <td className="py-2.5 px-4 text-navy-700 dark:text-slate-300">
                      {s.topicSummary || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                      {s.summary?.hadir || 0}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-slate-600 dark:text-slate-300">
                      {s.summary?.sakit || 0}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-slate-600 dark:text-slate-300">
                      {s.summary?.izin || 0}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-red-700 dark:text-red-400">
                      {s.summary?.alpa || 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
