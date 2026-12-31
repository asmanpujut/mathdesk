import {
  collection,
  collectionGroup,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { CalendarDays, Check, Pencil, Trash2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { AttendanceRecapPanel } from '../../components/AttendanceRecapPanel';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType, sanitizeId } from '../../lib/firebase';
import {
  normalizeStudentsByName,
  needsAlphabeticalAbsenRepair,
  syncAlphabeticalAbsenInFirestore,
} from '../../lib/studentOrder';
import type {
  AcademicSettings,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  Classroom,
  ClassStudent,
} from '../../types/lms';

interface AdminAttendancePageProps {
  classes: Classroom[];
  academicSettings?: AcademicSettings;
  appName?: string;
}

const STATUS_OPTIONS: AttendanceStatus[] = ['Hadir', 'Sakit', 'Izin', 'Alpa'];

export function AdminAttendancePage({
  classes,
  academicSettings,
  appName = 'MathDesk',
}: AdminAttendancePageProps) {
  const { profile } = useAuth();
  const [selectedClassId, setSelectedClassId] = useState('');
  const [tab, setTab] = useState<'input' | 'history' | 'recap'>('input');

  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [allRecords, setAllRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [meetingNumber, setMeetingNumber] = useState(1);
  const [topicSummary, setTopicSummary] = useState('');
  const [statuses, setStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [deletingSession, setDeletingSession] = useState<AttendanceSession | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!selectedClassId && classes.length > 0) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  const resetFormForNew = (loadedStudents: ClassStudent[], loadedSessions: AttendanceSession[]) => {
    setEditingSessionId(null);
    setDate(new Date().toISOString().slice(0, 10));
    setMeetingNumber((loadedSessions[0]?.meetingNumber || 0) + 1);
    setTopicSummary('');
    const defaultStatuses: Record<string, AttendanceStatus> = {};
    loadedStudents.forEach((s) => {
      defaultStatuses[s.uid] = 'Hadir';
    });
    setStatuses(defaultStatuses);
    setNotes({});
  };

  const loadClassAttendance = async (classId: string) => {
    if (!classId || !auth.currentUser) return;
    setLoading(true);
    try {
      const [stSnap, sessSnap, recSnap] = await Promise.all([
        getDocs(
          query(collection(db, 'classes', classId, 'students'), orderBy('absenNumber', 'asc'), limit(100))
        ),
        getDocs(
          query(collection(db, 'attendance_sessions'), where('classId', '==', classId), limit(150))
        ),
        getDocs(
          query(collectionGroup(db, 'records'), where('classId', '==', classId), limit(1000))
        ),
      ]);
      if (!auth.currentUser) return;

      const rawStudents = stSnap.docs.map((d) => d.data() as ClassStudent);
      const loadedStudents = normalizeStudentsByName(rawStudents);
      setStudents(loadedStudents);

      if (profile?.role === 'admin' && needsAlphabeticalAbsenRepair(rawStudents)) {
        // Auto-repair duplicate/misordered absenNumber in Firestore silently
        syncAlphabeticalAbsenInFirestore(classId, rawStudents).catch((err) => {
          console.warn('Gagal menyinkronkan nomor urut absen:', err);
        });
      }

      const loadedSessions = sessSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceSession, 'id'>) }))
        .sort((a, b) => b.meetingNumber - a.meetingNumber || b.date.localeCompare(a.date));
      setSessions(loadedSessions);

      resetFormForNew(loadedStudents, loadedSessions);

      setAllRecords(recSnap.docs.map((r) => r.data() as AttendanceRecord));
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, `attendance_sessions/${classId}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedClassId) {
      loadClassAttendance(selectedClassId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClassId]);

  const showNotice = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 3500);
  };

  const handleEditSession = async (sess: AttendanceSession) => {
    if (!auth.currentUser) return;
    try {
      const recSnap = await getDocs(
        query(collection(db, 'attendance_sessions', sess.id, 'records'), limit(100))
      );
      if (!auth.currentUser) return;
      const sessionRecords = recSnap.docs.map((d) => d.data() as AttendanceRecord);

      const nextStatuses: Record<string, AttendanceStatus> = {};
      const nextNotes: Record<string, string> = {};
      students.forEach((st) => {
        const match = sessionRecords.find((r) => r.studentUid === st.uid);
        nextStatuses[st.uid] = match?.status || 'Hadir';
        nextNotes[st.uid] = match?.note || '';
      });

      setEditingSessionId(sess.id);
      setDate(sess.date);
      setMeetingNumber(sess.meetingNumber);
      setTopicSummary(sess.topicSummary || '');
      setStatuses(nextStatuses);
      setNotes(nextNotes);
      setTab('input');
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, `attendance_sessions/${sess.id}/records`);
    }
  };

  const handleSaveSession = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedClassId || !profile?.uid || students.length === 0) return;
    setSaving(true);

    const cls = classes.find((c) => c.id === selectedClassId);
    const baseId = sanitizeId(`absen_${selectedClassId}_m${meetingNumber}_${date}`);
    const sessionId = editingSessionId
      ? editingSessionId
      : sessions.some((s) => s.id === baseId)
      ? sanitizeId(`${baseId}_${Date.now().toString().slice(-4)}`)
      : baseId;

    let hadir = 0;
    let sakit = 0;
    let izin = 0;
    let alpa = 0;

    students.forEach((st) => {
      const val = statuses[st.uid] || 'Hadir';
      if (val === 'Hadir') hadir += 1;
      else if (val === 'Sakit') sakit += 1;
      else if (val === 'Izin') izin += 1;
      else alpa += 1;
    });

    try {
      const batch = writeBatch(db);
      const sessionRef = doc(db, 'attendance_sessions', sessionId);

      if (editingSessionId) {
        batch.update(sessionRef, {
          classId: selectedClassId,
          className: cls?.name || selectedClassId,
          date,
          meetingNumber: Number(meetingNumber),
          topicSummary: topicSummary.trim().slice(0, 240),
          summary: { hadir, sakit, izin, alpa },
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(sessionRef, {
          classId: selectedClassId,
          className: cls?.name || selectedClassId,
          date,
          meetingNumber: Number(meetingNumber),
          topicSummary: topicSummary.trim().slice(0, 240),
          summary: { hadir, sakit, izin, alpa },
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      students.forEach((st) => {
        const status = statuses[st.uid] || 'Hadir';
        batch.set(doc(db, 'attendance_sessions', sessionId, 'records', st.uid), {
          sessionId,
          studentUid: st.uid,
          studentName: st.displayName,
          classId: selectedClassId,
          date,
          meetingNumber: Number(meetingNumber),
          status,
          note: (notes[st.uid] || '').trim().slice(0, 240),
          updatedAt: serverTimestamp(),
        });
      });

      await batch.commit();
      const wasEditing = Boolean(editingSessionId);
      const savedMeeting = meetingNumber;
      await loadClassAttendance(selectedClassId);
      showNotice(
        wasEditing
          ? `Absensi Pertemuan ${savedMeeting} berhasil diperbarui.`
          : `Absensi Pertemuan ${savedMeeting} berhasil disimpan.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `attendance_sessions/${sessionId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteSession = async () => {
    if (!deletingSession) return;
    setDeleting(true);
    try {
      const recSnap = await getDocs(
        query(collection(db, 'attendance_sessions', deletingSession.id, 'records'), limit(150))
      );
      const batch = writeBatch(db);
      recSnap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(db, 'attendance_sessions', deletingSession.id));
      await batch.commit();

      const deletedMeeting = deletingSession.meetingNumber;
      setDeletingSession(null);
      await loadClassAttendance(selectedClassId);
      showNotice(`Sesi absensi Pertemuan ${deletedMeeting} telah dihapus.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `attendance_sessions/${deletingSession.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const activeClassName = classes.find((c) => c.id === selectedClassId)?.name || 'Kelas';

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100">
            Absensi Kehadiran
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Catat, ubah, atau hapus sesi kehadiran per pertemuan serta pantau rekap kelas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Pilih Kelas"
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="px-3 py-2 text-sm glass-input text-navy-800 dark:text-slate-100 border rounded-lg font-medium"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                Kelas {c.name}
              </option>
            ))}
          </select>

          <div className="inline-flex p-1 glass-track rounded-lg">
            <button
              type="button"
              onClick={() => setTab('input')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'input'
                  ? 'glass-tab-active'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {editingSessionId ? 'Edit Pertemuan' : 'Catat Pertemuan'}
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'history'
                  ? 'glass-tab-active'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Riwayat Sesi ({sessions.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('recap')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'recap'
                  ? 'glass-tab-active'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Rekap Absensi
            </button>
          </div>
        </div>
      </div>

      {savedNotice && (
        <div className="no-print px-4 py-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {tab === 'input' && (
        <form onSubmit={handleSaveSession} className="space-y-6">
          {editingSessionId && (
            <div className="px-4 py-3 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-blue-800 dark:text-blue-200">
              <span>
                Sedang mengedit data absensi <strong>Pertemuan Ke-{meetingNumber}</strong> ({date}).
              </span>
              <button
                type="button"
                onClick={() => resetFormForNew(students, sessions)}
                className="inline-flex items-center gap-1 px-2.5 py-1 glass-input border border-blue-300/60 dark:border-blue-500/40 rounded-md font-medium"
              >
                <X className="w-3.5 h-3.5" />
                <span>Batal Edit</span>
              </button>
            </div>
          )}

          <div className="glass-panel rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                Tanggal
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                Pertemuan Ke-
              </label>
              <input
                type="number"
                min={1}
                required
                value={meetingNumber}
                onChange={(e) => setMeetingNumber(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                Topik Ringkas (Opsional)
              </label>
              <input
                type="text"
                placeholder="Mis. Persamaan Kuadrat"
                value={topicSummary}
                onChange={(e) => setTopicSummary(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
              />
            </div>
          </div>

          <div className="glass-panel rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-300/45 dark:border-slate-700/45 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
                Daftar Hadir Siswa ({students.length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  const allHadir: Record<string, AttendanceStatus> = {};
                  students.forEach((s) => {
                    allHadir[s.uid] = 'Hadir';
                  });
                  setStatuses(allHadir);
                }}
                className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
              >
                Tandai Semua Hadir
              </button>
            </div>

            {students.length === 0 ? (
              <p className="p-8 text-sm text-slate-500 dark:text-slate-400 text-center">
                Belum ada siswa di kelas ini. Tambahkan siswa di menu Kelas &amp; Pengguna terlebih dahulu.
              </p>
            ) : (
              <div className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                {students.map((st) => {
                  const current = statuses[st.uid] || 'Hadir';
                  return (
                    <div
                      key={st.uid}
                      className="px-6 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-xs font-mono text-slate-400 tabular-nums w-6">
                          {st.absenNumber}.
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-navy-900 dark:text-slate-100 truncate">
                            {st.displayName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            NIS {st.nis || '—'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="inline-flex rounded-lg border border-slate-300/55 dark:border-slate-700/55 p-0.5 glass-subtle">
                          {STATUS_OPTIONS.map((opt) => {
                            const active = current === opt;
                            const activeStyle =
                              opt === 'Hadir'
                                ? 'bg-emerald-600 text-white'
                                : opt === 'Alpa'
                                ? 'bg-red-600 text-white'
                                : 'bg-amber-600 text-white';
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => setStatuses((p) => ({ ...p, [st.uid]: opt }))}
                                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                                  active
                                    ? activeStyle
                                    : 'text-slate-600 dark:text-slate-400 hover:text-navy-900 dark:hover:text-slate-100'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>

                        <input
                          type="text"
                          placeholder="Catatan"
                          value={notes[st.uid] || ''}
                          onChange={(e) => setNotes((p) => ({ ...p, [st.uid]: e.target.value }))}
                          className="px-3 py-1.5 text-xs glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg w-40"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {students.length > 0 && (
              <div className="px-6 py-4 glass-subtle border-t border-slate-300/45 dark:border-slate-700/45 flex justify-end gap-2">
                {editingSessionId && (
                  <button
                    type="button"
                    onClick={() => resetFormForNew(students, sessions)}
                    className="px-4 py-2.5 glass-input border text-navy-700 dark:text-slate-200 text-sm font-medium rounded-lg"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 btn-gold font-semibold text-sm rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {saving
                    ? 'Menyimpan...'
                    : editingSessionId
                    ? 'Simpan Perubahan Absensi'
                    : 'Simpan Absensi Pertemuan'}
                </button>
              </div>
            )}
          </div>
        </form>
      )}

      {tab === 'history' && (
        <div className="glass-panel rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-300/45 dark:border-slate-700/45 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
              Riwayat Sesi Absensi — {activeClassName}
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {sessions.length} pertemuan tercatat
            </span>
          </div>

          {sessions.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <CalendarDays className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Belum ada riwayat sesi absensi untuk kelas ini.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
              {sessions.map((sess) => (
                <div
                  key={sess.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/45 dark:hover:bg-slate-800/35"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-navy-900 dark:text-slate-100">
                        Pertemuan Ke-{sess.meetingNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{sess.date}</span>
                      {sess.topicSummary && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{sess.topicSummary}</span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        {sess.summary?.hadir || 0} Hadir
                      </span>
                      {' · '}
                      <span>{sess.summary?.sakit || 0} Sakit</span>
                      {' · '}
                      <span>{sess.summary?.izin || 0} Izin</span>
                      {' · '}
                      <span className={sess.summary?.alpa ? 'text-red-700 dark:text-red-400 font-medium' : ''}>
                        {sess.summary?.alpa || 0} Alpa
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleEditSession(sess)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-navy-700 dark:text-slate-200 border border-slate-300/55 dark:border-slate-700/55 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingSession(sess)}
                      aria-label={`Hapus sesi pertemuan ${sess.meetingNumber}`}
                      className="p-1.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'recap' && (
        <AttendanceRecapPanel
          className={activeClassName}
          students={students}
          sessions={sessions}
          records={allRecords}
          academicSettings={academicSettings}
          appName={appName}
          loading={loading}
          lowThreshold={80}
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingSession)}
        busy={deleting}
        title={
          deletingSession
            ? `Hapus Sesi Absensi Pertemuan ${deletingSession.meetingNumber}?`
            : ''
        }
        description={
          deletingSession
            ? `Catatan kehadiran pada tanggal ${deletingSession.date} akan dihapus dan rekap persentase akan disesuaikan.`
            : ''
        }
        onCancel={() => setDeletingSession(null)}
        onConfirm={handleConfirmDeleteSession}
      />
    </div>
  );
}
