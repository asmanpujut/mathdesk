import { collectionGroup, getDocs, limit, query, where } from 'firebase/firestore';
import { CalendarCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import type { AttendanceRecord } from '../../types/lms';

export function StudentAttendancePage() {
  const { profile } = useAuth();
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!profile?.uid || !auth.currentUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const snap = await getDocs(
          query(collectionGroup(db, 'records'), where('studentUid', '==', profile.uid), limit(80))
        );
        if (!auth.currentUser) return;
        const list = snap.docs
          .map((d) => d.data() as AttendanceRecord)
          .sort((a, b) => b.date.localeCompare(a.date));
        setRecords(list);
      } catch (error) {
        if (!auth.currentUser) return;
        handleFirestoreError(error, OperationType.LIST, 'records');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [profile?.uid]);

  const total = records.length;
  const hadir = records.filter((r) => r.status === 'Hadir').length;
  const sakit = records.filter((r) => r.status === 'Sakit').length;
  const izin = records.filter((r) => r.status === 'Izin').length;
  const alpa = records.filter((r) => r.status === 'Alpa').length;
  const pct = total > 0 ? Math.round((hadir / total) * 100) : 100;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
          Riwayat Kehadiran Pribadi
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Catatan kehadiran pembelajaran matematika Anda per pertemuan.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="glass-panel rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Persentase Hadir</p>
          <p className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">{pct}%</p>
        </div>
        <div className="glass-panel rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Hadir</p>
          <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">{hadir}</p>
        </div>
        <div className="glass-panel rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Sakit</p>
          <p className="text-xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1">{sakit}</p>
        </div>
        <div className="glass-panel rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Izin</p>
          <p className="text-xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1">{izin}</p>
        </div>
        <div className="glass-panel rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Alpa</p>
          <p className="text-xl font-bold text-red-700 dark:text-red-400 tabular-nums mt-1">{alpa}</p>
        </div>
      </div>

      <div className="glass-panel rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Memuat data kehadiran...</div>
        ) : records.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <CalendarCheck className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm text-slate-500 dark:text-slate-400">Belum ada catatan kehadiran pribadi Anda.</p>
          </div>
        ) : (
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Tanggal</th>
                <th className="py-3 px-4">Pertemuan</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
              {records.map((r, i) => (
                <tr key={i} className="hover:bg-white/45 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 tabular-nums text-slate-700 dark:text-slate-200">{r.date}</td>
                  <td className="py-3 px-4 tabular-nums text-slate-600 dark:text-slate-300">
                    Pertemuan {r.meetingNumber || '—'}
                  </td>
                  <td
                    className={`py-3 px-4 font-medium ${
                      r.status === 'Hadir'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : r.status === 'Alpa'
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {r.status}
                  </td>
                  <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{r.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
