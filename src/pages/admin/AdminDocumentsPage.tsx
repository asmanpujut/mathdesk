import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  Archive,
  BookMarked,
  CalendarDays,
  CalendarRange,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  ListOrdered,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  FIELD_LIMITS,
  formatDocumentPhaseLabel,
  normalizeDocumentCategory,
  normalizeDocumentPhase,
  type AcademicSettings,
  type AdminDocument,
  type AdminDocumentActiveCategory,
  type AdminDocumentPhase,
  type AdminDocumentSemester,
} from '../../types/lms';

interface AdminDocumentsPageProps {
  academicSettings: AcademicSettings;
}

const CATEGORIES: {
  id: AdminDocumentActiveCategory;
  label: string;
  shortDesc: string;
  icon: typeof FileText;
}[] = [
  {
    id: 'CP dan TP',
    label: 'CP dan TP',
    shortDesc: 'Capaian & Tujuan Pembelajaran',
    icon: FileText,
  },
  {
    id: 'ATP',
    label: 'ATP',
    shortDesc: 'Alur Tujuan Pembelajaran',
    icon: ListOrdered,
  },
  {
    id: 'Prota',
    label: 'Prota',
    shortDesc: 'Program Tahunan',
    icon: CalendarRange,
  },
  {
    id: 'Prosem',
    label: 'Prosem',
    shortDesc: 'Program Semester',
    icon: CalendarDays,
  },
  {
    id: 'Modul Ajar',
    label: 'Modul Ajar',
    shortDesc: 'Perangkat & Rencana Ajar',
    icon: FileSpreadsheet,
  },
  {
    id: 'Buku Teks',
    label: 'Buku Teks',
    shortDesc: 'Buku Guru, Siswa & Referensi',
    icon: BookMarked,
  },
  {
    id: 'Lain-lain',
    label: 'Lain-lain',
    shortDesc: 'Berkas & Dokumen Lainnya',
    icon: Archive,
  },
];

const PHASE_OPTIONS: AdminDocumentPhase[] = ['Semua', 'Fase E', 'Fase F'];
const SEMESTER_OPTIONS: AdminDocumentSemester[] = ['Tahunan', 'Ganjil', 'Genap'];

function isValidHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > FIELD_LIMITS.ADMIN_DOC_URL_MAX) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isGoogleDriveUrl(raw: string): boolean {
  try {
    const host = new URL(raw.trim()).hostname.toLowerCase();
    return (
      host === 'drive.google.com' ||
      host === 'docs.google.com' ||
      host.endsWith('.drive.google.com') ||
      host.endsWith('.docs.google.com')
    );
  } catch {
    return false;
  }
}

export function AdminDocumentsPage({ academicSettings }: AdminDocumentsPageProps) {
  const { profile } = useAuth();
  const [docs, setDocs] = useState<AdminDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | AdminDocumentActiveCategory>('all');
  const [gradeFilter, setGradeFilter] = useState<'all' | AdminDocumentPhase>('all');
  const [semesterFilter, setSemesterFilter] = useState<'all' | AdminDocumentSemester>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminDocument | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<AdminDocumentActiveCategory>('CP dan TP');
  const [driveUrl, setDriveUrl] = useState('');
  const [gradeLevel, setGradeLevel] = useState<AdminDocumentPhase>('Semua');
  const [semester, setSemester] = useState<AdminDocumentSemester>('Tahunan');
  const [academicYear, setAcademicYear] = useState(academicSettings.academicYear);
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete dialog state
  const [deleteTarget, setDeleteTarget] = useState<AdminDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadDocuments = useCallback(async () => {
    if (!auth.currentUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'admin_documents'), orderBy('updatedAt', 'desc'), limit(200))
      );
      if (!auth.currentUser) return;
      setDocs(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AdminDocument, 'id'>),
        }))
      );
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, 'admin_documents');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const showNotice = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const openCreateModal = (presetCategory?: AdminDocumentActiveCategory) => {
    setEditing(null);
    setTitle('');
    setCategory(
      presetCategory || (categoryFilter !== 'all' ? categoryFilter : 'CP dan TP')
    );
    setDriveUrl('');
    setGradeLevel('Semua');
    setSemester(academicSettings.activeSemester);
    setAcademicYear(academicSettings.academicYear);
    setDescription('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (item: AdminDocument) => {
    setEditing(item);
    setTitle(item.title);
    setCategory(normalizeDocumentCategory(item.category));
    setDriveUrl(item.driveUrl);
    setGradeLevel(normalizeDocumentPhase(item.gradeLevel));
    setSemester(item.semester);
    setAcademicYear(item.academicYear || academicSettings.academicYear);
    setDescription(item.description || '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !profile?.uid) return;
    setFormError(null);

    const cleanTitle = title.trim();
    const cleanUrl = driveUrl.trim();
    const cleanYear = academicYear.trim().slice(0, 20);
    const cleanDesc = description.trim();

    if (cleanTitle.length < 1 || cleanTitle.length > FIELD_LIMITS.ADMIN_DOC_TITLE_MAX) {
      setFormError(`Judul berkas wajib diisi (1–${FIELD_LIMITS.ADMIN_DOC_TITLE_MAX} karakter).`);
      return;
    }
    if (!isValidHttpUrl(cleanUrl)) {
      setFormError(
        'Link Google Drive harus berupa URL valid yang diawali https:// atau http://'
      );
      return;
    }
    if (cleanDesc.length > FIELD_LIMITS.ADMIN_DOC_DESC_MAX) {
      setFormError(`Keterangan maksimal ${FIELD_LIMITS.ADMIN_DOC_DESC_MAX} karakter.`);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: cleanTitle,
        category,
        driveUrl: cleanUrl,
        gradeLevel,
        semester,
        academicYear: cleanYear,
        description: cleanDesc,
      };

      if (editing) {
        await updateDoc(doc(db, 'admin_documents', editing.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        showNotice(`Berkas "${cleanTitle}" berhasil diperbarui.`);
      } else {
        await addDoc(collection(db, 'admin_documents'), {
          ...payload,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showNotice(`Berkas "${cleanTitle}" berhasil ditambahkan.`);
      }

      setModalOpen(false);
      await loadDocuments();
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.WRITE, 'admin_documents');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !auth.currentUser) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'admin_documents', deleteTarget.id));
      setDeleteTarget(null);
      showNotice(`Berkas "${deleteTarget.title}" berhasil dihapus.`);
      await loadDocuments();
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.DELETE, `admin_documents/${deleteTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyUrl = async (item: AdminDocument) => {
    try {
      await navigator.clipboard.writeText(item.driveUrl);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const countsByCategory = useMemo(() => {
    const counts: Record<AdminDocumentActiveCategory, number> = {
      'CP dan TP': 0,
      ATP: 0,
      Prota: 0,
      Prosem: 0,
      'Modul Ajar': 0,
      'Buku Teks': 0,
      'Lain-lain': 0,
    };
    docs.forEach((d) => {
      const key = normalizeDocumentCategory(d.category);
      if (key in counts) counts[key] += 1;
    });
    return counts;
  }, [docs]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return docs.filter((item) => {
      if (categoryFilter !== 'all' && normalizeDocumentCategory(item.category) !== categoryFilter) {
        return false;
      }
      if (gradeFilter !== 'all' && normalizeDocumentPhase(item.gradeLevel) !== gradeFilter) return false;
      if (semesterFilter !== 'all' && item.semester !== semesterFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.category} ${item.description || ''} ${item.academicYear || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [docs, searchQuery, categoryFilter, gradeFilter, semesterFilter]);

  const showDriveHint =
    driveUrl.trim().length > 0 && isValidHttpUrl(driveUrl) && !isGoogleDriveUrl(driveUrl);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100">
            Berkas Administrasi Guru
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Kelola tautan Google Drive untuk perangkat pembelajaran · Semester{' '}
            {academicSettings.activeSemester} · TA {academicSettings.academicYear}
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm btn-gold font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Berkas</span>
        </button>
      </div>

      {/* Interactive Category Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const active = categoryFilter === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() =>
                setCategoryFilter((prev) => (prev === cat.id ? 'all' : cat.id))
              }
              className={`text-left glass-panel rounded-xl p-4 space-y-2 transition-all cursor-pointer ${
                active
                  ? 'ring-2 ring-navy-800 dark:ring-amber-400'
                  : 'hover:bg-white/75 dark:hover:bg-white/[0.04]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    active
                      ? 'btn-gold font-semibold'
                      : 'bg-amber-500/12 dark:bg-amber-400/15 text-amber-700 dark:text-amber-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-2xl font-bold text-navy-900 dark:text-slate-100 tabular-nums">
                  {countsByCategory[cat.id]}
                </span>
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-navy-900 dark:text-slate-100">
                  {cat.label}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {cat.shortDesc}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div className="px-4 py-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari judul atau keterangan berkas..."
            className="w-full pl-8 pr-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400/70"
          />
        </div>

        <select
          aria-label="Filter kategori berkas"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | AdminDocumentActiveCategory)}
          className="px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg"
        >
          <option value="all">Semua Kategori ({docs.length})</option>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label} ({countsByCategory[c.id]})
            </option>
          ))}
        </select>

        <select
          aria-label="Filter fase"
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value as 'all' | AdminDocumentPhase)}
          className="px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg"
        >
          <option value="all">Semua Fase</option>
          {PHASE_OPTIONS.map((p) => (
            <option key={p} value={p}>
              {p === 'Semua'
                ? 'Umum / Semua Fase'
                : p === 'Fase E'
                ? 'Fase E (Kelas X)'
                : 'Fase F (Kelas XI–XII)'}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter semester berkas"
          value={semesterFilter}
          onChange={(e) => setSemesterFilter(e.target.value as 'all' | AdminDocumentSemester)}
          className="px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg"
        >
          <option value="all">Semua Semester</option>
          {SEMESTER_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s === 'Tahunan' ? 'Tahunan' : `Semester ${s}`}
            </option>
          ))}
        </select>
      </div>

      {/* Documents Table */}
      <div className="glass-panel rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-14 bg-slate-200/55 dark:bg-slate-800/55 rounded-lg animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <FolderOpen className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-navy-700 dark:text-slate-300">
              {docs.length === 0
                ? 'Belum ada berkas administrasi yang disimpan.'
                : 'Tidak ada berkas yang sesuai dengan filter.'}
            </p>
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline"
            >
              Tambah Link Google Drive Pertama
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 min-w-[240px]">Judul Berkas</th>
                  <th className="py-3 px-4 min-w-[150px]">Kategori</th>
                  <th className="py-3 px-4 min-w-[140px]">Fase &amp; Periode</th>
                  <th className="py-3 px-4 min-w-[160px]">Tautan Google Drive</th>
                  <th className="py-3 px-4 text-right min-w-[100px]">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                {filtered.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-white/45 dark:hover:bg-slate-800/35 align-top"
                  >
                    <td className="py-3.5 px-4 space-y-1">
                      <p className="font-semibold text-navy-900 dark:text-slate-100">
                        {item.title}
                      </p>
                      {item.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                          {item.description}
                        </p>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="inline-block text-xs font-medium px-2.5 py-0.5 rounded-md bg-amber-500/12 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 whitespace-nowrap">
                        {normalizeDocumentCategory(item.category)}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums space-y-0.5">
                      <p className="font-medium text-navy-800 dark:text-slate-200">
                        {formatDocumentPhaseLabel(item.gradeLevel)}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {item.semester === 'Tahunan' ? 'Tahunan' : `Sem. ${item.semester}`}
                        {item.academicYear ? ` · ${item.academicYear}` : ''}
                      </p>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <a
                          href={item.driveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
                          title={item.driveUrl}
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isGoogleDriveUrl(item.driveUrl) ? 'Buka Drive' : 'Buka Tautan'}
                          </span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopyUrl(item)}
                          title="Salin link Google Drive"
                          aria-label="Salin link Google Drive"
                          className="p-1 text-slate-400 hover:text-navy-700 dark:hover:text-slate-200 rounded"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          title="Edit berkas"
                          aria-label={`Edit ${item.title}`}
                          className="p-1.5 text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 rounded-md hover:bg-white/60 dark:hover:bg-slate-800/60"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          title="Hapus berkas"
                          aria-label={`Hapus ${item.title}`}
                          className="p-1.5 text-slate-500 hover:text-red-700 dark:hover:text-red-400 rounded-md hover:bg-white/60 dark:hover:bg-slate-800/60"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 glass-scrim"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-xl glass-modal rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-300/45 dark:border-slate-700/45 pb-3">
              <h2 className="font-display text-lg font-bold text-navy-900 print:text-black dark:text-slate-100">
                {editing ? 'Edit Berkas Administrasi' : 'Tambah Berkas Administrasi'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal"
                className="p-1 text-slate-400 hover:text-navy-700 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="px-3.5 py-2.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-200">
                {formError}
              </div>
            )}

            <div>
              <label
                htmlFor="doc-title"
                className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1"
              >
                Judul Berkas
              </label>
              <input
                id="doc-title"
                type="text"
                required
                maxLength={FIELD_LIMITS.ADMIN_DOC_TITLE_MAX}
                placeholder="Contoh: Modul Ajar Fungsi Kuadrat Fase E"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400/70"
              />
            </div>

            <div>
              <label
                htmlFor="doc-category"
                className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1"
              >
                Kategori Berkas
              </label>
              <select
                id="doc-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as AdminDocumentActiveCategory)}
                className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="doc-url"
                className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1"
              >
                Link Google Drive
              </label>
              <input
                id="doc-url"
                type="url"
                required
                maxLength={FIELD_LIMITS.ADMIN_DOC_URL_MAX}
                placeholder="https://drive.google.com/file/d/... atau https://docs.google.com/..."
                value={driveUrl}
                onChange={(e) => setDriveUrl(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400/70"
              />
              {showDriveHint && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                  Tautan bukan domain Google Drive/Docs, namun tetap dapat disimpan.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="doc-grade"
                  className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1"
                >
                  Fase
                </label>
                <select
                  id="doc-grade"
                  value={gradeLevel}
                  onChange={(e) => setGradeLevel(e.target.value as AdminDocumentPhase)}
                  className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg"
                >
                  {PHASE_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p === 'Semua'
                        ? 'Semua Fase'
                        : p === 'Fase E'
                        ? 'Fase E (Kelas X)'
                        : 'Fase F (Kelas XI–XII)'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="doc-semester"
                  className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1"
                >
                  Semester
                </label>
                <select
                  id="doc-semester"
                  value={semester}
                  onChange={(e) => setSemester(e.target.value as AdminDocumentSemester)}
                  className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg"
                >
                  {SEMESTER_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="doc-year"
                  className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1"
                >
                  Tahun Ajaran
                </label>
                <input
                  id="doc-year"
                  type="text"
                  maxLength={20}
                  placeholder="2026/2027"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="doc-desc"
                className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1"
              >
                Keterangan / Catatan (Opsional)
              </label>
              <textarea
                id="doc-desc"
                rows={3}
                maxLength={FIELD_LIMITS.ADMIN_DOC_DESC_MAX}
                placeholder="Contoh: Kurikulum Merdeka edisi revisi, folder lengkap PDF & DOCX."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400/70"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium glass-input border text-navy-700 dark:text-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs btn-gold font-semibold rounded-lg disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Berkas'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Berkas?"
        description={`Tautan berkas "${deleteTarget?.title || ''}" akan dihapus dari daftar administrasi. File asli di Google Drive tidak terpengaruh.`}
        confirmLabel="Hapus Berkas"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
