import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { CalendarRange, Check, Palette, RotateCcw } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { AppLogo, isValidLogoUrl } from '../../components/AppLogo';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  FIELD_LIMITS,
  type AcademicSettings,
  type AppIdentity,
  type Classroom,
  type SemesterType,
} from '../../types/lms';

interface AdminSettingsPageProps {
  mode: 'semester' | 'identity';
  classes: Classroom[];
  academicSettings: AcademicSettings;
  appIdentity: AppIdentity;
  onRefreshClasses: () => Promise<void>;
  onRefreshAcademicSettings: () => Promise<void>;
  onRefreshAppIdentity: () => Promise<void>;
}

export function AdminSettingsPage({
  mode,
  classes,
  academicSettings,
  appIdentity,
  onRefreshClasses,
  onRefreshAcademicSettings,
  onRefreshAppIdentity,
}: AdminSettingsPageProps) {
  const { profile } = useAuth();

  // Active semester settings state
  const [semesterDraft, setSemesterDraft] = useState<SemesterType>(academicSettings.activeSemester);
  const [academicYearDraft, setAcademicYearDraft] = useState(academicSettings.academicYear);
  const [syncToClasses, setSyncToClasses] = useState(true);
  const [savingSemester, setSavingSemester] = useState(false);
  const [semesterFeedback, setSemesterFeedback] = useState<string | null>(null);
  const [semesterError, setSemesterError] = useState<string | null>(null);

  // App identity settings state
  const [appNameDraft, setAppNameDraft] = useState(appIdentity.appName);
  const [logoUrlDraft, setLogoUrlDraft] = useState(appIdentity.logoUrl);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [identityFeedback, setIdentityFeedback] = useState<string | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);

  useEffect(() => {
    setSemesterDraft(academicSettings.activeSemester);
    setAcademicYearDraft(academicSettings.academicYear);
  }, [academicSettings.activeSemester, academicSettings.academicYear]);

  useEffect(() => {
    setAppNameDraft(appIdentity.appName);
    setLogoUrlDraft(appIdentity.logoUrl);
  }, [appIdentity.appName, appIdentity.logoUrl]);

  const handleSaveAcademicSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !profile?.uid) return;
    setSemesterError(null);
    setSemesterFeedback(null);

    const cleanYear = academicYearDraft.trim();
    if (cleanYear.length < 4 || cleanYear.length > 20) {
      setSemesterError('Tahun ajaran harus antara 4 hingga 20 karakter (contoh: 2026/2027).');
      return;
    }

    setSavingSemester(true);
    try {
      await setDoc(
        doc(db, 'app_settings', 'academic'),
        {
          activeSemester: semesterDraft,
          academicYear: cleanYear,
          teacherName: (academicSettings.teacherName || profile.displayName || '').trim().slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX),
          teacherNip: (academicSettings.teacherNip || profile.identityNumber || '').trim().slice(0, FIELD_LIMITS.IDENTITY_NUMBER_MAX),
          updatedBy: profile.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      if (syncToClasses && classes.length > 0) {
        const batch = writeBatch(db);
        let hasUpdates = false;

        classes.forEach((cls) => {
          if (cls.academicYear !== cleanYear) {
            batch.update(doc(db, 'classes', cls.id), {
              academicYear: cleanYear,
              updatedAt: serverTimestamp(),
            });
            hasUpdates = true;
          }
        });

        const cfgSnap = await getDocs(query(collection(db, 'grade_configs'), limit(100)));
        const validClassIds = new Set(classes.map((c) => c.id));
        cfgSnap.docs.forEach((d) => {
          if (!validClassIds.has(d.id)) return;
          const data = d.data() as { semester?: string; academicYear?: string };
          if (data.semester !== semesterDraft || data.academicYear !== cleanYear) {
            batch.update(d.ref, {
              semester: semesterDraft,
              academicYear: cleanYear,
              updatedAt: serverTimestamp(),
            });
            hasUpdates = true;
          }
        });

        if (hasUpdates) {
          await batch.commit();
          await onRefreshClasses();
        }
      }

      await onRefreshAcademicSettings();
      setSemesterFeedback(
        `Semester aktif disimpan: Semester ${semesterDraft} · TA ${cleanYear}.`
      );
      setTimeout(() => setSemesterFeedback(null), 4500);
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.WRITE, 'app_settings/academic');
    } finally {
      setSavingSemester(false);
    }
  };

  const handleSaveAppIdentity = async (e: FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !profile?.uid) return;
    setIdentityError(null);
    setIdentityFeedback(null);

    const cleanName = appNameDraft.trim();
    const cleanLogo = logoUrlDraft.trim();

    if (cleanName.length < 1 || cleanName.length > FIELD_LIMITS.APP_NAME_MAX) {
      setIdentityError(`Nama aplikasi wajib diisi (1–${FIELD_LIMITS.APP_NAME_MAX} karakter).`);
      return;
    }

    if (cleanLogo.length > FIELD_LIMITS.LOGO_URL_MAX) {
      setIdentityError(`Link logo maksimal ${FIELD_LIMITS.LOGO_URL_MAX} karakter.`);
      return;
    }

    if (cleanLogo && !isValidLogoUrl(cleanLogo)) {
      setIdentityError('Link logo harus berupa URL valid yang diawali https:// atau http://');
      return;
    }

    setSavingIdentity(true);
    try {
      await setDoc(doc(db, 'app_settings', 'identity'), {
        appName: cleanName,
        logoUrl: cleanLogo,
        updatedBy: profile.uid,
        updatedAt: serverTimestamp(),
      });
      await onRefreshAppIdentity();
      setIdentityFeedback(`Identitas aplikasi berhasil disimpan sebagai "${cleanName}".`);
      setTimeout(() => setIdentityFeedback(null), 4500);
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.WRITE, 'app_settings/identity');
    } finally {
      setSavingIdentity(false);
    }
  };

  const handleResetIdentityDraft = () => {
    setIdentityError(null);
    setIdentityFeedback(null);
    setAppNameDraft('MathDesk');
    setLogoUrlDraft('');
  };

  if (mode === 'semester') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100">
            Semester Aktif
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Atur semester dan tahun ajaran aktif yang digunakan di seluruh fitur absensi, jurnal, nilai, dan laporan.
          </p>
        </div>

        <section className="glass-panel rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <CalendarRange className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
                  Pengaturan Semester Aktif
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Semester Ganjil mencakup bulan Juli–Desember, sedangkan Semester Genap mencakup bulan Januari–Juni.
                </p>
              </div>
            </div>
            <p className="text-xs font-medium text-navy-700 dark:text-slate-300 tabular-nums shrink-0">
              Aktif saat ini: Semester {academicSettings.activeSemester} · TA {academicSettings.academicYear}
            </p>
          </div>

          {semesterError && (
            <div className="px-3.5 py-2.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-200">
              {semesterError}
            </div>
          )}

          {semesterFeedback && (
            <div className="px-3.5 py-2.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{semesterFeedback}</span>
            </div>
          )}

          <form onSubmit={handleSaveAcademicSettings} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-4">
              <span className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1.5">
                Semester Aktif
              </span>
              <div className="grid grid-cols-2 p-1 glass-track rounded-lg">
                {(['Ganjil', 'Genap'] as const).map((sem) => (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => setSemesterDraft(sem)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      semesterDraft === sem
                        ? 'glass-tab-active'
                        : 'text-slate-600 dark:text-slate-400 hover:text-navy-900 dark:hover:text-slate-100'
                    }`}
                  >
                    Semester {sem}
                  </button>
                ))}
              </div>
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="active-academic-year"
                className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1.5"
              >
                Tahun Ajaran
              </label>
              <input
                id="active-academic-year"
                type="text"
                required
                minLength={4}
                maxLength={20}
                placeholder="2026/2027"
                value={academicYearDraft}
                onChange={(e) => setAcademicYearDraft(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-400/70"
              />
            </div>

            <div className="md:col-span-3 flex items-center pb-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncToClasses}
                  onChange={(e) => setSyncToClasses(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-amber-500 focus:ring-amber-400/70"
                />
                <span>Terapkan ke semua kelas &amp; konfigurasi nilai</span>
              </label>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={savingSemester}
                className="w-full px-4 py-2 text-xs btn-gold font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {savingSemester ? 'Menyimpan...' : 'Simpan Semester'}
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100">
          Identitas Aplikasi
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Kelola nama dan logo aplikasi yang ditampilkan di halaman login, sidebar, judul tab browser, serta dokumen ekspor.
        </p>
      </div>

      <section className="glass-panel rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
                Nama &amp; Logo Aplikasi
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Masukkan tautan URL gambar untuk logo. Kosongkan URL untuk menggunakan logo default.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 px-3 py-2 glass-subtle border rounded-xl shrink-0">
            <AppLogo
              logoUrl={logoUrlDraft}
              appName={appNameDraft.trim() || 'MathDesk'}
              size="sm"
            />
            <div className="min-w-0">
              <span className="block text-xs font-bold font-display text-navy-900 dark:text-slate-100 truncate max-w-[160px]">
                {appNameDraft.trim() || 'MathDesk'}
              </span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Pratinjau langsung
              </span>
            </div>
          </div>
        </div>

        {identityError && (
          <div className="px-3.5 py-2.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-200">
            {identityError}
          </div>
        )}

        {identityFeedback && (
          <div className="px-3.5 py-2.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{identityFeedback}</span>
          </div>
        )}

        <form onSubmit={handleSaveAppIdentity} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label
              htmlFor="app-identity-name"
              className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1.5"
            >
              Nama Aplikasi
            </label>
            <input
              id="app-identity-name"
              type="text"
              required
              minLength={1}
              maxLength={FIELD_LIMITS.APP_NAME_MAX}
              placeholder="Contoh: MathDesk"
              value={appNameDraft}
              onChange={(e) => setAppNameDraft(e.target.value)}
              className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400/70"
            />
          </div>

          <div className="md:col-span-5">
            <label
              htmlFor="app-identity-logo-url"
              className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1.5"
            >
              Link Logo (URL Gambar)
            </label>
            <input
              id="app-identity-logo-url"
              type="url"
              maxLength={FIELD_LIMITS.LOGO_URL_MAX}
              placeholder="https://contoh.com/logo.png (kosongkan untuk logo default)"
              value={logoUrlDraft}
              onChange={(e) => setLogoUrlDraft(e.target.value)}
              className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400/70"
            />
          </div>

          <div className="md:col-span-3 flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetIdentityDraft}
              title="Kembalikan ke default MathDesk"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium glass-input border text-navy-700 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-slate-800/60 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Default</span>
            </button>
            <button
              type="submit"
              disabled={savingIdentity}
              className="flex-1 px-4 py-2 text-xs btn-gold font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {savingIdentity ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
