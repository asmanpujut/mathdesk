import {
  collection,
  collectionGroup,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { AttendanceRecapPanel } from '../../components/AttendanceRecapPanel';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { normalizeStudentsByName } from '../../lib/studentOrder';
import type {
  AcademicSettings,
  AttendanceRecord,
  AttendanceSession,
  Classroom,
  ClassStudent,
} from '../../types/lms';

interface HomeroomAttendancePageProps {
  classes: Classroom[];
  academicSettings?: AcademicSettings;
  appName?: string;
}

export function HomeroomAttendancePage({
  classes,
  academicSettings,
  appName = 'MathDesk',
}: HomeroomAttendancePageProps) {
  const { effectiveClassId } = useAuth();
  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const className = classes.find((c) => c.id === effectiveClassId)?.name || 'Kelas Perwalian';

  useEffect(() => {
    const load = async () => {
      if (!effectiveClassId || !auth.currentUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [stSnap, sessSnap, recSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'classes', effectiveClassId, 'students'),
              orderBy('absenNumber', 'asc'),
              limit(100)
            )
          ),
          getDocs(
            query(
              collection(db, 'attendance_sessions'),
              where('classId', '==', effectiveClassId),
              limit(150)
            )
          ),
          getDocs(
            query(
              collectionGroup(db, 'records'),
              where('classId', '==', effectiveClassId),
              limit(1000)
            )
          ),
        ]);
        if (!auth.currentUser) return;
        setStudents(normalizeStudentsByName(stSnap.docs.map((d) => d.data() as ClassStudent)));
        setSessions(
          sessSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceSession, 'id'>) }))
            .sort((a, b) => b.date.localeCompare(a.date))
        );
        setRecords(recSnap.docs.map((d) => d.data() as AttendanceRecord));
      } catch (error) {
        if (!auth.currentUser) return;
        handleFirestoreError(error, OperationType.LIST, 'records');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [effectiveClassId]);

  return (
    <div className="space-y-6">
      <div className="no-print">
        <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100">
          Rekap Absensi — {className}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Akses read-only laporan kehadiran matematika siswa per bulan dan per semester di kelas perwalian Anda.
        </p>
      </div>

      <AttendanceRecapPanel
        className={className}
        students={students}
        sessions={sessions}
        records={records}
        academicSettings={academicSettings}
        appName={appName}
        loading={loading}
      />
    </div>
  );
}
