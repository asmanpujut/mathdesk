import { collection, doc, getCountFromServer, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import {
  ArrowRight,
  Award,
  BookOpen,
  Check,
  FolderOpen,
  Mail,
  Palette,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { NavRoute } from '../../components/AppShell';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { FIELD_LIMITS, type AcademicSettings, type AppIdentity, type Classroom } from '../../types/lms';

interface AdminProfilePageProps {
  classes: Classroom[];
  academicSettings: AcademicSettings;
  appIdentity: AppIdentity;
  onNavigate: (route: NavRoute) => void;
}

export function AdminProfilePage({
  classes,
  academicSettings,
  appIdentity,
  onNavigate,
}: AdminProfilePageProps) {
  const { profile, refreshProfile } = useAuth();
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [identityNumber, setIdentityNumber] = useState(profile?.identityNumber || '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [stats, setStats] = useState({
    students: 0,
    journals: 0,
    documents: 0,
    assessments: 0,
  });

  useEffect(() => {
    setDisplayName(profile?.displayName || '');
    setIdentityNumber(profile?.identityNumber || '');
  }, [profile?.displayName, profile?.identityNumber]);

  useEffect(() => {
    const loadStats = async () => {
      if (!auth.currentUser) return;
      try {
        const [stSnap, jSnap, dSnap, aSnap] = await Promise.all([
          getCountFromServer(query(collection(db, 'users'), where('role', '==', 'siswa'))),
          getCountFromServer(collection(db, 'learning_journals')),
          getCountFromServer(collection(db, 'admin_documents')),
          getCountFromServer(collection(db, 'student_assessments')),
        ]);
        const classSum = classes.reduce((sum, c) => sum + (c.studentCount || 0), 0);
        setStats({
          students: Math.max(stSnap.data().count, classSum),
          journals: jSnap.data().count,
          documents: dSnap.data().count,
          assessments: aSnap.data().count,
        });
      } catch (err) {
        if (!auth.currentUser) return;
        handleFirestoreError(err, OperationType.LIST, 'admin_profile_stats');
      }
    };
    loadStats();
  }, [classes]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile?.uid || !auth.currentUser) return;
    setErrorMsg(null);
    setFeedback(null);

    const cleanName = displayName.trim();
    const cleanIdentity = identityNumber.trim().slice(0, FIELD_LIMITS.IDENTITY_NUMBER_MAX);

    if (cleanName.length < 1 || cleanName.length > FIELD_LIMITS.DISPLAY_NAME_MAX) {
      setErrorMsg(`Nama lengkap wajib diisi (1–${FIELD_LIMITS.DISPLAY_NAME_MAX} karakter).`);
      return;
    }

    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        displayName: cleanName,
        identityNumber: cleanIdentity,
        updatedAt: serverTimestamp(),
      });
      try {
        window.localStorage.setItem('mathdesk_admin_name_custom', '1');
      } catch {
        // Ignore storage errors
      }
      await refreshProfile();
      setFeedback('Profil guru berhasil diperbarui.');
      setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      if (!auth.currentUser) return;
      handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
      setErrorMsg('Gagal menyimpan perubahan profil. Silakan coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const initials = (profile?.displayName || 'G')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
          Profil Guru (Admin)
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Kelola identitas pengajar, nomor induk, serta ringkasan aktivitas pembelajaran Anda.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Profile Form */}
        <form onSubmit={handleSave} className="lg:col-span-7 glass-panel rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-4 pb-4 border-b border-slate-300/45 dark:border-slate-700/45">
            <div className="w-14 h-14 rounded-2xl bg-blue-700 text-white font-display text-lg font-bold flex items-center justify-center shrink-0">
              {initials || 'G'}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                {profile?.displayName || 'Guru Matematika'}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Guru Matematika (Admin)</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  Sem. {academicSettings.activeSemester} ({academicSettings.academicYear})
                </span>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="px-3.5 py-2.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-200">
              {errorMsg}
            </div>
          )}

          {feedback && (
            <div className="px-3.5 py-2.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label
                htmlFor="admin-display-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Nama Lengkap &amp; Gelar
              </label>
              <input
                id="admin-display-name"
                type="text"
                required
                maxLength={FIELD_LIMITS.DISPLAY_NAME_MAX}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Contoh: Adi Stiawan, S.Si"
                className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="admin-identity-number"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                NIP / NUPTK (Opsional)
              </label>
              <input
                id="admin-identity-number"
                type="text"
                maxLength={FIELD_LIMITS.IDENTITY_NUMBER_MAX}
                value={identityNumber}
                onChange={(e) => setIdentityNumber(e.target.value)}
                placeholder="Contoh: 19900101 201501 1 001"
                className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email Akun Google (Login Admin)
              </span>
              <div className="flex items-center gap-2 px-3 py-2 glass-subtle border border-slate-300/45 dark:border-slate-700/45 rounded-lg text-sm text-slate-600 dark:text-slate-300">
                <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate font-mono text-xs">{profile?.email || '—'}</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Email digunakan sebagai identitas login Admin Google dan tidak dapat diubah di sini.
              </p>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white rounded-lg transition-colors disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Profil'}
            </button>
          </div>
        </form>

        {/* Right Summary Column */}
        <div className="lg:col-span-5 space-y-6">
          <div className="glass-panel rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Ringkasan Mengajar
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('master_classes')}
                className="text-left p-3.5 glass-subtle border border-slate-300/45 dark:border-slate-700/45 rounded-lg hover:bg-white/60 dark:hover:bg-slate-800/50 transition-colors"
              >
                <Users className="w-4 h-4 text-blue-700 dark:text-blue-400 mb-1.5" />
                <p className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {classes.length}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Kelas ({stats.students} siswa)
                </p>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('journals')}
                className="text-left p-3.5 glass-subtle border border-slate-300/45 dark:border-slate-700/45 rounded-lg hover:bg-white/60 dark:hover:bg-slate-800/50 transition-colors"
              >
                <BookOpen className="w-4 h-4 text-indigo-700 dark:text-indigo-400 mb-1.5" />
                <p className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {stats.journals}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Jurnal Kelas</p>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('assessments')}
                className="text-left p-3.5 glass-subtle border border-slate-300/45 dark:border-slate-700/45 rounded-lg hover:bg-white/60 dark:hover:bg-slate-800/50 transition-colors"
              >
                <Award className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mb-1.5" />
                <p className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {stats.assessments}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Asesmen Siswa</p>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('documents')}
                className="text-left p-3.5 glass-subtle border border-slate-300/45 dark:border-slate-700/45 rounded-lg hover:bg-white/60 dark:hover:bg-slate-800/50 transition-colors"
              >
                <FolderOpen className="w-4 h-4 text-amber-700 dark:text-amber-400 mb-1.5" />
                <p className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {stats.documents}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Berkas Guru</p>
              </button>
            </div>
          </div>

          <div className="glass-panel rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Identitas &amp; Semester Aplikasi
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Aplikasi aktif: <strong className="text-slate-900 dark:text-slate-100">{appIdentity.appName}</strong> · Semester{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {academicSettings.activeSemester} {academicSettings.academicYear}
              </strong>
              .
            </p>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
            >
              <span>Kelola di Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
