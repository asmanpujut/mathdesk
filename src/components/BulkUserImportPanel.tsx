import {
  collection,
  doc,
  getCountFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  Check,
  Download,
  Plus,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  createProvisionedAuthAccount,
  db,
  handleFirestoreError,
  normalizeUsername,
  OperationType,
  sanitizeId,
} from '../lib/firebase';
import {
  FIELD_LIMITS,
  type Classroom,
  type ClassStudent,
  type UserProfile,
} from '../types/lms';

interface BulkUserImportPanelProps {
  classes: Classroom[];
  existingUsers: UserProfile[];
  defaultRole?: BulkRole;
  onCompleted: () => Promise<void>;
}

type BulkRole = 'siswa' | 'wali_kelas';
type StudentImportMode = 'account_and_roster' | 'roster_only';

interface BulkDraftRow {
  rowKey: string;
  displayName: string;
  username: string;
  password: string;
  identityNumber: string;
  classId: string;
  absenNumber: string;
  status?: 'idle' | 'success' | 'error';
  message?: string;
}

function generateSuggestedUsername(displayName: string, takenSet: Set<string>): string {
  const parts = displayName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let base = parts.slice(0, 2).join('.');
  if (base.length < 3) {
    base = normalizeUsername(displayName) || 'user';
  }
  base = normalizeUsername(base).slice(0, 24);
  if (base.length < 3) base = `${base}123`.slice(0, 6);

  let candidate = base;
  let suffix = 1;
  while (takenSet.has(candidate)) {
    candidate = `${base}${suffix}`;
    suffix += 1;
  }
  takenSet.add(candidate);
  return candidate;
}

function splitDelimitedLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
  if (line.includes(';')) return line.split(';').map((c) => c.trim());
  return line.split(',').map((c) => c.trim());
}

export function BulkUserImportPanel({
  classes,
  existingUsers,
  defaultRole,
  onCompleted,
}: BulkUserImportPanelProps) {
  const [role, setRole] = useState<BulkRole>(defaultRole || 'siswa');
  useEffect(() => {
    if (defaultRole) setRole(defaultRole);
  }, [defaultRole]);
  const [studentMode, setStudentMode] = useState<StudentImportMode>('account_and_roster');
  const [defaultClassId, setDefaultClassId] = useState<string>(classes[0]?.id || '');
  const [defaultPassword, setDefaultPassword] = useState('mathdesk123');
  const [rawInput, setRawInput] = useState('');
  const [rows, setRows] = useState<BulkDraftRow[]>([]);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [summaryNotice, setSummaryNotice] = useState<{
    ok: number;
    failed: number;
    detail?: string;
  } | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  useEffect(() => {
    if (!defaultClassId && classes.length > 0) {
      setDefaultClassId(classes[0].id);
    } else if (defaultClassId && classes.length > 0 && !classes.some((c) => c.id === defaultClassId)) {
      setDefaultClassId(classes[0].id);
    }
  }, [classes, defaultClassId]);

  const existingUsernames = useMemo(
    () =>
      new Set(
        existingUsers
          .map((u) => (u.username || u.email.split('@')[0] || '').toLowerCase())
          .filter(Boolean)
      ),
    [existingUsers]
  );

  const matchClassId = (rawClassToken: string): string => {
    const clean = rawClassToken.trim().toLowerCase();
    if (!clean) return defaultClassId;
    const byId = classes.find((c) => c.id.toLowerCase() === clean);
    if (byId) return byId.id;
    const byName = classes.find((c) => c.name.toLowerCase() === clean);
    if (byName) return byName.id;
    const partial = classes.find((c) => c.name.toLowerCase().includes(clean));
    return partial ? partial.id : defaultClassId;
  };

  const handleParseText = (textOverride?: string) => {
    setParseError(null);
    setSummaryNotice(null);
    const source = (textOverride ?? rawInput).trim();
    if (!source) {
      setParseError('Masukkan atau tempel daftar data terlebih dahulu.');
      return;
    }

    const lines = source
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setParseError('Tidak ada baris data yang valid.');
      return;
    }

    const takenUsernames = new Set<string>(existingUsernames);
    const parsedRows: BulkDraftRow[] = [];

    lines.forEach((line, idx) => {
      const cols = splitDelimitedLine(line);
      if (cols.length === 0) return;

      // Skip CSV header row if detected
      const firstLower = cols[0].toLowerCase();
      if (
        idx === 0 &&
        ['nama', 'nama lengkap', 'no', 'no absen', 'username'].includes(firstLower)
      ) {
        return;
      }

      if (role === 'siswa' && studentMode === 'roster_only') {
        // Supported:
        // [Nama]
        // [Nama, NIS]
        // [No, Nama, NIS]
        const firstIsAbsen = /^\d+$/.test(cols[0]) && cols.length >= 2;
        const absen = firstIsAbsen ? cols[0] : '';
        const name = (firstIsAbsen ? cols[1] : cols[0]) || '';
        const nis = (firstIsAbsen ? cols[2] : cols[1]) || '';
        if (!name.trim()) return;
        parsedRows.push({
          rowKey: `row_${Date.now()}_${idx}`,
          displayName: name.trim(),
          username: '',
          password: '',
          identityNumber: nis.trim(),
          classId: defaultClassId,
          absenNumber: absen,
          status: 'idle',
        });
        return;
      }

      if (role === 'siswa') {
        // Supported:
        // [Nama]
        // [Nama, NIS] (if 2nd col is digits) OR [Nama, Username]
        // [Nama, Username, Password, NIS?, Kelas?]
        const name = cols[0] || '';
        if (!name.trim()) return;
        const col1 = cols[1] || '';
        const col2 = cols[2] || '';
        const col3 = cols[3] || '';
        const col4 = cols[4] || '';

        let uname = '';
        let pwd = '';
        let nis = '';
        let clsId = defaultClassId;

        if (cols.length === 2 && /^\d+$/.test(col1)) {
          nis = col1;
          uname = generateSuggestedUsername(name, takenUsernames);
          pwd = defaultPassword;
        } else {
          uname = col1 ? normalizeUsername(col1) : generateSuggestedUsername(name, takenUsernames);
          if (col1) takenUsernames.add(uname);
          pwd = col2 || defaultPassword;
          nis = col3;
          clsId = col4 ? matchClassId(col4) : defaultClassId;
        }

        parsedRows.push({
          rowKey: `row_${Date.now()}_${idx}`,
          displayName: name.trim(),
          username: uname,
          password: pwd,
          identityNumber: nis.trim(),
          classId: clsId,
          absenNumber: '',
          status: 'idle',
        });
        return;
      }

      // Wali Kelas:
      // [Nama, Username?, Password?, Kelas?, NIP?]
      const name = cols[0] || '';
      if (!name.trim()) return;
      const col1 = cols[1] || '';
      const col2 = cols[2] || '';
      const col3 = cols[3] || '';
      const col4 = cols[4] || '';

      const uname = col1 ? normalizeUsername(col1) : generateSuggestedUsername(name, takenUsernames);
      if (col1) takenUsernames.add(uname);

      parsedRows.push({
        rowKey: `row_${Date.now()}_${idx}`,
        displayName: name.trim(),
        username: uname,
        password: col2 || defaultPassword,
        identityNumber: col4.trim(),
        classId: col3 ? matchClassId(col3) : defaultClassId,
        absenNumber: '',
        status: 'idle',
      });
    });

    if (parsedRows.length === 0) {
      setParseError('Tidak ditemukan baris data valid untuk diproses.');
      return;
    }

    setRows(parsedRows);
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawInput(text);
    handleParseText(text);
    e.target.value = '';
  };

  const handleLoadExample = () => {
    setParseError(null);
    setSummaryNotice(null);
    if (role === 'siswa' && studentMode === 'roster_only') {
      const sample = [
        '1;Alya Putri Ramadhani;20261101',
        '2;Bagas Pratama Wijaya;20261102',
        '3;Citra Lestari Kusuma;20261103',
      ].join('\n');
      setRawInput(sample);
      handleParseText(sample);
    } else if (role === 'siswa') {
      const sample = [
        'Alya Putri Ramadhani;alya.xi1;siswa123;20261101',
        'Bagas Pratama Wijaya;bagas.xi1;siswa123;20261102',
        'Citra Lestari Kusuma;citra.xi1;siswa123;20261103',
      ].join('\n');
      setRawInput(sample);
      handleParseText(sample);
    } else {
      const cls1 = classes[0]?.name || 'XI IPA 1';
      const cls2 = classes[1]?.name || cls1;
      const sample = [
        `Budi Santoso, S.Pd.;wali.budi;wali1234;${cls1};198504122010011002`,
        `Siti Rahmawati, M.Pd.;wali.siti;wali1234;${cls2};198709152012122001`,
      ].join('\n');
      setRawInput(sample);
      handleParseText(sample);
    }
  };

  const handleDownloadTemplate = () => {
    let header = '';
    let sampleRows: string[] = [];
    if (role === 'siswa' && studentMode === 'roster_only') {
      header = 'No Absen,Nama Lengkap,NIS';
      sampleRows = ['1,Alya Putri Ramadhani,20261101', '2,Bagas Pratama Wijaya,20261102'];
    } else if (role === 'siswa') {
      header = 'Nama Lengkap,Username,Password,NIS,Kelas';
      const clsName = classes.find((c) => c.id === defaultClassId)?.name || 'XI IPA 1';
      sampleRows = [
        `Alya Putri Ramadhani,alya.xi1,siswa123,20261101,${clsName}`,
        `Bagas Pratama Wijaya,bagas.xi1,siswa123,20261102,${clsName}`,
      ];
    } else {
      header = 'Nama Lengkap,Username,Password,Kelas,NIP';
      const clsName = classes.find((c) => c.id === defaultClassId)?.name || 'XI IPA 1';
      sampleRows = [
        `Budi Santoso S.Pd.,wali.budi,wali1234,${clsName},198504122010011002`,
      ];
    }
    const csv = `${header}\n${sampleRows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Template_${role === 'siswa' ? 'Siswa' : 'Wali_Kelas'}_MathDesk.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const updateRow = (rowKey: string, patch: Partial<BulkDraftRow>) => {
    setRows((prev) =>
      prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch, status: 'idle', message: undefined } : r))
    );
  };

  const addEmptyRow = () => {
    setRows((prev) => [
      ...prev,
      {
        rowKey: `row_${Date.now()}_${prev.length}`,
        displayName: '',
        username: '',
        password: defaultPassword,
        identityNumber: '',
        classId: defaultClassId,
        absenNumber: '',
        status: 'idle',
      },
    ]);
  };

  const removeRow = (rowKey: string) => {
    setRows((prev) => prev.filter((r) => r.rowKey !== rowKey));
  };

  const requiresAccount = !(role === 'siswa' && studentMode === 'roster_only');

  const validateRow = (row: BulkDraftRow, batchUsernames: Map<string, number>): string | null => {
    if (!row.displayName.trim()) return 'Nama wajib diisi';
    if (!row.classId) return 'Kelas wajib dipilih';
    if (requiresAccount) {
      const cleanU = normalizeUsername(row.username);
      if (cleanU.length < 3) return 'Username min. 3 karakter';
      if (existingUsernames.has(cleanU)) return 'Username sudah terdaftar';
      if ((batchUsernames.get(cleanU) || 0) > 1) return 'Username ganda di daftar ini';
      if ((row.password || '').length < 6) return 'Password min. 6 karakter';
    }
    return null;
  };

  const batchUsernameCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (!requiresAccount) return counts;
    rows.forEach((r) => {
      const u = normalizeUsername(r.username);
      if (u) counts.set(u, (counts.get(u) || 0) + 1);
    });
    return counts;
  }, [rows, requiresAccount]);

  const invalidCount = useMemo(
    () => rows.filter((r) => validateRow(r, batchUsernameCounts) !== null).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, batchUsernameCounts, requiresAccount, existingUsernames]
  );

  const handleExecuteImport = async () => {
    if (rows.length === 0 || invalidCount > 0 || processing) return;
    setProcessing(true);
    setSummaryNotice(null);
    setParseError(null);

    try {
      // Pre-compute starting absenNumber and used numbers per target class for Siswa
      const classIdsUsed = Array.from(new Set(rows.map((r) => r.classId).filter(Boolean)));
      const nextAbsenByClass = new Map<string, number>();
      const usedAbsenByClass = new Map<string, Set<number>>();
      if (role === 'siswa') {
        for (const cid of classIdsUsed) {
          const stSnap = await getDocs(query(collection(db, 'classes', cid, 'students'), limit(500)));
          let maxAbsen = 0;
          const usedSet = new Set<number>();
          stSnap.docs.forEach((d) => {
            const st = d.data() as ClassStudent;
            if (typeof st.absenNumber === 'number' && Number.isInteger(st.absenNumber) && st.absenNumber >= 1) {
              usedSet.add(st.absenNumber);
              if (st.absenNumber > maxAbsen) {
                maxAbsen = st.absenNumber;
              }
            }
          });
          usedAbsenByClass.set(cid, usedSet);
          nextAbsenByClass.set(cid, Math.max(maxAbsen, stSnap.size) + 1);
        }
      }

      const allocateAbsen = (classId: string, preferred?: number): number => {
        let usedSet = usedAbsenByClass.get(classId);
        if (!usedSet) {
          usedSet = new Set<number>();
          usedAbsenByClass.set(classId, usedSet);
        }
        if (typeof preferred === 'number' && Number.isFinite(preferred) && preferred >= 1) {
          const rounded = Math.min(500, Math.round(preferred));
          if (!usedSet.has(rounded)) {
            usedSet.add(rounded);
            const curNext = nextAbsenByClass.get(classId) || 1;
            if (rounded >= curNext) nextAbsenByClass.set(classId, rounded + 1);
            return rounded;
          }
        }
        let candidate = nextAbsenByClass.get(classId) || 1;
        while (usedSet.has(candidate) && candidate < 500) {
          candidate += 1;
        }
        usedSet.add(candidate);
        nextAbsenByClass.set(classId, candidate + 1);
        return Math.min(500, candidate);
      };

      // Fast batch path for Roster-Only Siswa
      if (role === 'siswa' && studentMode === 'roster_only') {
        setProgress({ current: 0, total: rows.length });
        const chunkSize = 400;
        for (let i = 0; i < rows.length; i += chunkSize) {
          const slice = rows.slice(i, i + chunkSize);
          const batch = writeBatch(db);
          slice.forEach((r, idx) => {
            const cleanName = r.displayName.trim().slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX);
            const cleanNis = r.identityNumber.trim().slice(0, FIELD_LIMITS.IDENTITY_NUMBER_MAX);
            const studentUid = sanitizeId(
              `manual_${Date.now()}_${i + idx}_${cleanName.slice(0, 12)}`
            );
            const parsedAbsen = Number(r.absenNumber);
            const absenVal = allocateAbsen(
              r.classId,
              Number.isFinite(parsedAbsen) && parsedAbsen >= 1 ? parsedAbsen : undefined
            );

            batch.set(doc(db, 'classes', r.classId, 'students', studentUid), {
              uid: studentUid,
              displayName: cleanName,
              nis: cleanNis,
              absenNumber: absenVal,
            });
          });
          await batch.commit();
          setProgress({ current: Math.min(rows.length, i + slice.length), total: rows.length });
        }

        for (const cid of classIdsUsed) {
          const cntSnap = await getCountFromServer(collection(db, 'classes', cid, 'students'));
          await updateDoc(doc(db, 'classes', cid), {
            studentCount: cntSnap.data().count,
            updatedAt: serverTimestamp(),
          });
        }

        await onCompleted();
        setSummaryNotice({
          ok: rows.length,
          failed: 0,
          detail: `${rows.length} siswa berhasil ditambahkan ke daftar kelas.`,
        });
        setRows([]);
        setRawInput('');
        return;
      }

      // Account creation path (Siswa or Wali Kelas)
      let okCount = 0;
      let failCount = 0;
      const updatedRows: BulkDraftRow[] = [...rows];
      const affectedClasses = new Set<string>();
      let emailProviderBlocked = false;

      for (let i = 0; i < updatedRows.length; i += 1) {
        const row = updatedRows[i];
        setProgress({ current: i + 1, total: updatedRows.length });
        const cleanName = row.displayName.trim().slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX);
        const cleanIdNum = row.identityNumber.trim().slice(0, FIELD_LIMITS.IDENTITY_NUMBER_MAX);

        try {
          const created = await createProvisionedAuthAccount(row.username, row.password);

          await setDoc(doc(db, 'users', created.uid), {
            uid: created.uid,
            username: created.username,
            displayName: cleanName,
            email: created.email,
            role,
            classId: row.classId,
            identityNumber: cleanIdNum,
            isActive: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          if (role === 'siswa') {
            const absenVal = allocateAbsen(row.classId);

            await setDoc(doc(db, 'classes', row.classId, 'students', created.uid), {
              uid: created.uid,
              displayName: cleanName,
              nis: cleanIdNum,
              absenNumber: absenVal,
            });
            affectedClasses.add(row.classId);
          } else {
            await updateDoc(doc(db, 'classes', row.classId), {
              waliKelasUid: created.uid,
              waliKelasName: cleanName,
              updatedAt: serverTimestamp(),
            });
          }

          okCount += 1;
          updatedRows[i] = { ...row, status: 'success', message: 'Berhasil' };
        } catch (err: unknown) {
          failCount += 1;
          const code = (err as { code?: string })?.code || '';
          let msg = err instanceof Error ? err.message : 'Gagal membuat akun';
          if (code === 'auth/operation-not-allowed') {
            emailProviderBlocked = true;
            msg = 'Provider Email/Password belum aktif di Firebase Console';
          } else if (code === 'auth/email-already-in-use') {
            msg = 'Username sudah digunakan';
          }
          updatedRows[i] = { ...row, status: 'error', message: msg };
          if (emailProviderBlocked) {
            break;
          }
        }
      }

      for (const cid of affectedClasses) {
        const cntSnap = await getCountFromServer(collection(db, 'classes', cid, 'students'));
        await updateDoc(doc(db, 'classes', cid), {
          studentCount: cntSnap.data().count,
          updatedAt: serverTimestamp(),
        });
      }

      await onCompleted();

      if (emailProviderBlocked) {
        setParseError(
          'Provider Email/Password belum diaktifkan di Firebase Console. Aktifkan di Authentication → Sign-in method → Email/Password terlebih dahulu.'
        );
      }

      const remainingFailed = updatedRows.filter((r) => r.status !== 'success');
      setRows(remainingFailed);
      if (remainingFailed.length === 0) {
        setRawInput('');
      }
      setSummaryNotice({
        ok: okCount,
        failed: failCount,
        detail:
          failCount === 0
            ? `${okCount} akun ${role === 'siswa' ? 'Siswa' : 'Wali Kelas'} berhasil dibuat dan langsung aktif.`
            : `${okCount} akun berhasil dibuat, ${failCount} baris gagal (silakan periksa keterangan di tabel).`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'bulk_import_users');
    } finally {
      setProcessing(false);
      setProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Configuration & Input Panel */}
      <div className="glass-panel rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
              Tambah Siswa atau Wali Kelas Secara Masal
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tempel daftar dari Excel/Spreadsheet atau unggah file CSV, lalu periksa tabel pratinjau sebelum menyimpan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input text-navy-700 dark:text-slate-200 border border-slate-300/55 dark:border-slate-700/55 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Template CSV</span>
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input text-navy-700 dark:text-slate-200 border border-slate-300/55 dark:border-slate-700/55 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Unggah CSV / TXT</span>
              <input
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {/* Role & Options Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <span className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1.5">
              Peran yang Ditambahkan
            </span>
            <div className="grid grid-cols-2 p-1 glass-track rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setRole('siswa');
                  setRows([]);
                  setSummaryNotice(null);
                  setParseError(null);
                }}
                className={`py-1.5 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  role === 'siswa'
                    ? 'glass-tab-active'
                    : 'text-slate-600 dark:text-slate-400 hover:text-navy-900 dark:hover:text-slate-100'
                }`}
              >
                Siswa
              </button>
              <button
                type="button"
                onClick={() => {
                  setRole('wali_kelas');
                  setRows([]);
                  setSummaryNotice(null);
                  setParseError(null);
                }}
                className={`py-1.5 px-2.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  role === 'wali_kelas'
                    ? 'glass-tab-active'
                    : 'text-slate-600 dark:text-slate-400 hover:text-navy-900 dark:hover:text-slate-100'
                }`}
              >
                Wali Kelas
              </button>
            </div>
          </div>

          {role === 'siswa' && (
            <div>
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1.5">
                Jenis Penambahan Siswa
              </label>
              <select
                value={studentMode}
                onChange={(e) => {
                  setStudentMode(e.target.value as StudentImportMode);
                  setRows([]);
                  setSummaryNotice(null);
                }}
                className="w-full px-3 py-2 text-xs glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
              >
                <option value="account_and_roster">Buat Akun Login + Daftar Kelas</option>
                <option value="roster_only">Daftar Kelas Saja (Absensi &amp; Nilai)</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1.5">
              Kelas Default
            </label>
            <select
              value={defaultClassId}
              onChange={(e) => setDefaultClassId(e.target.value)}
              className="w-full px-3 py-2 text-xs glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
            >
              {classes.length === 0 ? (
                <option value="">Belum ada kelas</option>
              ) : (
                classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
          </div>

          {requiresAccount && (
            <div>
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1.5">
                Password Default (jika kolom kosong)
              </label>
              <input
                type="text"
                minLength={6}
                value={defaultPassword}
                onChange={(e) => setDefaultPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full px-3 py-2 text-xs font-mono glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
              />
            </div>
          )}
        </div>

        {/* Textarea Input */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="bulk-import-textarea"
              className="text-xs font-medium text-navy-700 dark:text-slate-300"
            >
              Daftar {role === 'siswa' ? 'Siswa' : 'Wali Kelas'} (1 baris per orang · pemisah koma, titik koma, atau Tab Excel)
            </label>
            <button
              type="button"
              onClick={handleLoadExample}
              className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
            >
              Isi Contoh Format
            </button>
          </div>

          <textarea
            id="bulk-import-textarea"
            rows={5}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder={
              role === 'siswa' && studentMode === 'roster_only'
                ? 'Contoh (boleh hanya nama saja, atau No;Nama;NIS):\n1;Alya Putri Ramadhani;20261101\n2;Bagas Pratama Wijaya;20261102'
                : role === 'siswa'
                ? 'Contoh (Nama saja, atau Nama;Username;Password;NIS):\nAlya Putri Ramadhani;alya.xi1;siswa123;20261101\nBagas Pratama Wijaya;bagas.xi1;siswa123;20261102'
                : 'Contoh (Nama;Username;Password;Nama Kelas;NIP):\nBudi Santoso, S.Pd.;wali.budi;wali1234;XI IPA 1;198504122010011002'
            }
            className="w-full px-3.5 py-2.5 text-xs font-mono glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400/70"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {requiresAccount
                ? 'Jika username atau password dikosongkan, sistem otomatis membuatkan saran username dan memakai Password Default.'
                : 'Menambahkan siswa langsung ke daftar absensi dan buku nilai kelas yang dipilih.'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addEmptyRow}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium glass-input text-navy-700 dark:text-slate-200 border border-slate-300/55 dark:border-slate-700/55 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Baris Manual</span>
              </button>
              <button
                type="button"
                onClick={() => handleParseText()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium glass-btn-dark rounded-lg whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Proses ke Pratinjau</span>
              </button>
            </div>
          </div>
        </div>

        {parseError && (
          <div className="px-4 py-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{parseError}</span>
          </div>
        )}

        {summaryNotice && (
          <div
            className={`px-4 py-3 border rounded-lg text-xs flex items-center gap-2 ${
              summaryNotice.failed > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>{summaryNotice.detail}</span>
          </div>
        )}
      </div>

      {/* Editable Preview Table */}
      {rows.length > 0 && (
        <div className="glass-panel rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-300/45 dark:border-slate-700/45 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
                Pratinjau Data Masal ({rows.length} baris)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                {invalidCount > 0
                  ? `${invalidCount} baris perlu dilengkapi sebelum disimpan`
                  : 'Semua baris valid dan siap disimpan'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={processing}
                onClick={() => setRows([])}
                className="px-3 py-2 text-xs font-medium border border-slate-300/55 dark:border-slate-700/55 text-navy-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg whitespace-nowrap"
              >
                Bersihkan Daftar
              </button>
              <button
                type="button"
                disabled={processing || invalidCount > 0 || classes.length === 0}
                onClick={handleExecuteImport}
                className="px-4 py-2 text-xs btn-gold font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {processing && progress
                  ? `Menyimpan ${progress.current} / ${progress.total}...`
                  : `Simpan ${rows.length} ${role === 'siswa' ? 'Siswa' : 'Wali Kelas'}`}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 w-10">#</th>
                  {!requiresAccount && <th className="py-2.5 px-3 w-20">No Absen</th>}
                  <th className="py-2.5 px-3 min-w-[180px]">Nama Lengkap</th>
                  {requiresAccount && (
                    <>
                      <th className="py-2.5 px-3 min-w-[140px]">Username</th>
                      <th className="py-2.5 px-3 min-w-[120px]">Password</th>
                    </>
                  )}
                  <th className="py-2.5 px-3 min-w-[110px]">
                    {role === 'siswa' ? 'NIS' : 'NIP'}
                  </th>
                  <th className="py-2.5 px-3 min-w-[140px]">Kelas</th>
                  <th className="py-2.5 px-3 min-w-[140px]">Status</th>
                  <th className="py-2.5 px-3 text-right w-12">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                {rows.map((row, idx) => {
                  const errMsg = validateRow(row, batchUsernameCounts);
                  const displayMsg = row.status === 'error' ? row.message : errMsg;
                  return (
                    <tr key={row.rowKey} className="hover:bg-white/45 dark:hover:bg-slate-800/35">
                      <td className="py-2 px-3 tabular-nums text-slate-500 dark:text-slate-400">
                        {idx + 1}
                      </td>
                      {!requiresAccount && (
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            min={1}
                            placeholder="Auto"
                            value={row.absenNumber}
                            onChange={(e) => updateRow(row.rowKey, { absenNumber: e.target.value })}
                            className="w-16 px-2 py-1 glass-input border border-slate-300/55 dark:border-slate-700/55 text-navy-900 dark:text-slate-100 rounded tabular-nums"
                          />
                        </td>
                      )}
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={row.displayName}
                          onChange={(e) => updateRow(row.rowKey, { displayName: e.target.value })}
                          placeholder="Nama lengkap"
                          className="w-full px-2 py-1 glass-input border border-slate-300/55 dark:border-slate-700/55 text-navy-900 dark:text-slate-100 rounded"
                        />
                      </td>
                      {requiresAccount && (
                        <>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={row.username}
                              onChange={(e) => updateRow(row.rowKey, { username: e.target.value })}
                              placeholder="username"
                              className="w-full px-2 py-1 font-mono glass-input border border-slate-300/55 dark:border-slate-700/55 text-navy-900 dark:text-slate-100 rounded"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={row.password}
                              onChange={(e) => updateRow(row.rowKey, { password: e.target.value })}
                              placeholder="min 6 char"
                              className="w-full px-2 py-1 font-mono glass-input border border-slate-300/55 dark:border-slate-700/55 text-navy-900 dark:text-slate-100 rounded"
                            />
                          </td>
                        </>
                      )}
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={row.identityNumber}
                          onChange={(e) =>
                            updateRow(row.rowKey, { identityNumber: e.target.value })
                          }
                          placeholder="Opsional"
                          className="w-full px-2 py-1 glass-input border border-slate-300/55 dark:border-slate-700/55 text-navy-900 dark:text-slate-100 rounded tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <select
                          value={row.classId}
                          onChange={(e) => updateRow(row.rowKey, { classId: e.target.value })}
                          className="w-full px-2 py-1 glass-input border border-slate-300/55 dark:border-slate-700/55 text-navy-900 dark:text-slate-100 rounded"
                        >
                          <option value="">Pilih Kelas</option>
                          {classes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-3">
                        {displayMsg ? (
                          <span className="text-red-700 dark:text-red-400 font-medium">
                            {displayMsg}
                          </span>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                            Siap
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          disabled={processing}
                          onClick={() => removeRow(row.rowKey)}
                          aria-label={`Hapus baris ${idx + 1}`}
                          className="p-1 text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
