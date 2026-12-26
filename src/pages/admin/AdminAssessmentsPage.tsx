import {
  addDoc,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Check,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  FIELD_LIMITS,
  type AssessmentCategory,
  type Classroom,
  type StudentAssessment,
  type StudentAssessmentProgress,
} from '../../types/lms';

interface AdminAssessmentsPageProps {
  classes: Classroom[];
}

const CATEGORIES: AssessmentCategory[] = ['Tugas', 'UH', 'PTS', 'PAS', 'Latihan'];

function isValidHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > FIELD_LIMITS.ASSESSMENT_URL_MAX) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function AdminAssessmentsPage({ classes }: AdminAssessmentsPageProps) {
  const { profile } = useAuth();
  const [assessments, setAssessments] = useState<StudentAssessment[]>([]);
  const [progressByAssessment, setProgressByAssessment] = useState<
    Record<string, StudentAssessmentProgress[]>
  >({});
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create/Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudentAssessment | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<AssessmentCategory>('UH');
  const [url, setUrl] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Progress Detail Modal State
  const [progressModalItem, setProgressModalItem] = useState<StudentAssessment | null>(null);

  // Delete Confirm State
  const [deleteTarget, setDeleteTarget] = useState<StudentAssessment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const classMap = useMemo(() => {
    const map = new Map<string, string>();
    classes.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [classes]);

  const loadData = useCallback(async () => {
    if (!auth.currentUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [assSnap, progSnap] = await Promise.all([
        getDocs(
          query(collection(db, 'student_assessments'), orderBy('createdAt', 'desc'), limit(100))
        ),
        getDocs(query(collectionGroup(db, 'progress'), limit(1000))),
      ]);
      if (!auth.currentUser) return;

      const list = assSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<StudentAssessment, 'id'>),
      }));
      setAssessments(list);

      const grouped: Record<string, StudentAssessmentProgress[]> = {};
      progSnap.docs.forEach((d) => {
        const data = d.data() as StudentAssessmentProgress;
        if (!data.assessmentId) return;
        if (!grouped[data.assessmentId]) grouped[data.assessmentId] = [];
        grouped[data.assessmentId].push(data);
      });
      setProgressByAssessment(grouped);
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, 'student_assessments');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const showNotice = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const openCreateModal = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setCategory('UH');
    setUrl('');
    setDueDate('');
    setSelectedClassIds(classes.map((c) => c.id));
    setIsActive(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (item: StudentAssessment) => {
    setEditing(item);
    setTitle(item.title);
    setDescription(item.description || '');
    setCategory(item.category);
    setUrl(item.url);
    setDueDate(item.dueDate || '');
    setSelectedClassIds(item.classIds || []);
    setIsActive(item.isActive);
    setFormError(null);
    setModalOpen(true);
  };

  const toggleClassSelection = (classId: string) => {
    setSelectedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !profile?.uid) return;
    setFormError(null);

    const cleanTitle = title.trim();
    const cleanDesc = description.trim();
    const cleanUrl = url.trim();
    const cleanDue = dueDate.trim();

    if (cleanTitle.length < 1 || cleanTitle.length > FIELD_LIMITS.ASSESSMENT_TITLE_MAX) {
      setFormError(`Judul asesmen wajib diisi (1–${FIELD_LIMITS.ASSESSMENT_TITLE_MAX} karakter).`);
      return;
    }
    if (!isValidHttpUrl(cleanUrl)) {
      setFormError('Link asesmen harus berupa URL valid yang diawali https:// atau http://');
      return;
    }
    if (selectedClassIds.length === 0) {
      setFormError('Pilih minimal satu kelas tujuan.');
      return;
    }
    if (cleanDesc.length > FIELD_LIMITS.ASSESSMENT_DESC_MAX) {
      setFormError(`Deskripsi maksimal ${FIELD_LIMITS.ASSESSMENT_DESC_MAX} karakter.`);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: cleanTitle,
        description: cleanDesc,
        category,
        url: cleanUrl,
        classIds: selectedClassIds,
        dueDate: cleanDue,
        isActive,
      };

      if (editing) {
        await updateDoc(doc(db, 'student_assessments', editing.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        showNotice(`Asesmen "${cleanTitle}" berhasil diperbarui.`);
      } else {
        await addDoc(collection(db, 'student_assessments'), {
          ...payload,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showNotice(`Asesmen "${cleanTitle}" berhasil ditambahkan.`);
      }

      setModalOpen(false);
      await loadData();
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.WRITE, 'student_assessments');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: StudentAssessment) => {
    if (!auth.currentUser || togglingId) return;
    setTogglingId(item.id);
    const nextActive = !item.isActive;
    try {
      await updateDoc(doc(db, 'student_assessments', item.id), {
        isActive: nextActive,
        updatedAt: serverTimestamp(),
      });
      setAssessments((prev) =>
        prev.map((a) => (a.id === item.id ? { ...a, isActive: nextActive } : a))
      );
      showNotice(
        `Asesmen "${item.title}" ${nextActive ? 'diaktifkan dan tampil di Siswa' : 'dinonaktifkan'}.`
      );
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.UPDATE, `student_assessments/${item.id}`);
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !auth.currentUser) return;
    setDeleting(true);
    try {
      // Remove progress subdocs belonging to this assessment first
      const progSnap = await getDocs(
        query(collection(db, 'student_assessments', deleteTarget.id, 'progress'), where('assessmentId', '==', deleteTarget.id), limit(500))
      );
      await Promise.all(progSnap.docs.map((d) => deleteDoc(d.ref)));
      await deleteDoc(doc(db, 'student_assessments', deleteTarget.id));
      setDeleteTarget(null);
      showNotice(`Asesmen "${deleteTarget.title}" berhasil dihapus.`);
      await loadData();
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.DELETE, `student_assessments/${deleteTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyUrl = async (item: StudentAssessment) => {
    try {
      await navigator.clipboard.writeText(item.url);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assessments.filter((item) => {
      if (statusFilter === 'active' && !item.isActive) return false;
      if (statusFilter === 'inactive' && item.isActive) return false;
      if (classFilter !== 'all' && !item.classIds.includes(classFilter)) return false;
      if (q) {
        const hay = `${item.title} ${item.category} ${item.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assessments, searchQuery, classFilter, statusFilter]);

  const activeCount = assessments.filter((a) => a.isActive).length;
  const inactiveCount = assessments.length - activeCount;
  const totalCompletions = useMemo(() => {
    return Object.values(progressByAssessment).reduce(
      (sum, list) => sum + list.filter((p) => p.status === 'completed').length,
      0
    );
  }, [progressByAssessment]);

  const modalProgressList = useMemo(() => {
    if (!progressModalItem) return [];
    const list = progressByAssessment[progressModalItem.id] || [];
    return [...list].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'completed' ? -1 : 1;
      return a.studentName.localeCompare(b.studentName);
    });
  }, [progressModalItem, progressByAssessment]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Kelola Asesmen Siswa
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Atur tautan asesmen, aktifkan atau nonaktifkan penugasan untuk kelas tertentu, dan pantau progres siswa.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Asesmen</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Asesmen</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {assessments.length}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            Aktif (Tampil di Siswa)
          </p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {activeCount}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Nonaktif (Disembunyikan)
          </p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {inactiveCount}
          </p>
        </div>
        <div className="glass-panel rounded-xl p-5 space-y-1">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
            Total Ditandai Selesai
          </p>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {totalCompletions}
          </p>
        </div>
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
            placeholder="Cari judul asesmen..."
            className="w-full pl-8 pr-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <select
          aria-label="Filter kelas asesmen"
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-lg"
        >
          <option value="all">Semua Kelas</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <div className="inline-flex p-1 glass-track rounded-lg">
          {(
            [
              ['all', 'Semua'],
              ['active', 'Aktif'],
              ['inactive', 'Nonaktif'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === val
                  ? 'glass-tab-active'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Assessment List Table */}
      <div className="glass-panel rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 bg-slate-200/55 dark:bg-slate-800/55 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <ClipboardCheck className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {assessments.length === 0
                ? 'Belum ada asesmen dibuat.'
                : 'Tidak ada asesmen yang cocok dengan filter.'}
            </p>
            {assessments.length === 0 && (
              <button
                type="button"
                onClick={openCreateModal}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                Buat Asesmen Pertama
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 min-w-[230px]">Asesmen</th>
                  <th className="py-3 px-4 min-w-[140px]">Kelas Tujuan</th>
                  <th className="py-3 px-4 min-w-[160px]">Link Asesmen</th>
                  <th className="py-3 px-4 min-w-[140px]">Statistik Siswa</th>
                  <th className="py-3 px-4 min-w-[120px]">Status</th>
                  <th className="py-3 px-4 text-right min-w-[110px]">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                {filtered.map((item) => {
                  const prog = progressByAssessment[item.id] || [];
                  const openedCount = prog.length;
                  const completedCount = prog.filter((p) => p.status === 'completed').length;
                  const targetStudentTotal = item.classIds.reduce((sum, cid) => {
                    const cls = classes.find((c) => c.id === cid);
                    return sum + (cls?.studentCount || 0);
                  }, 0);
                  const classNames = item.classIds.map((cid) => classMap.get(cid) || cid);

                  return (
                    <tr key={item.id} className="hover:bg-white/45 dark:hover:bg-slate-800/35 align-top">
                      <td className="py-3.5 px-4 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {item.title}
                          </span>
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-blue-600/10 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300">
                            {item.category}
                          </span>
                        </div>
                        {item.description && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                            {item.description}
                          </p>
                        )}
                        {item.dueDate && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            Tenggat: {item.dueDate}
                          </p>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {classNames.join(', ')}
                        </p>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline max-w-[170px]"
                            title={item.url}
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Buka Tautan</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyUrl(item)}
                            title="Salin link asesmen"
                            aria-label="Salin link asesmen"
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 space-y-1">
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                          {completedCount} selesai · {openedCount} dibuka
                        </p>
                        {targetStudentTotal > 0 && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            dari {targetStudentTotal} siswa terdaftar
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => setProgressModalItem(item)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          <Users className="w-3 h-3" />
                          <span>Lihat Detail</span>
                        </button>
                      </td>

                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          disabled={togglingId === item.id}
                          onClick={() => handleToggleActive(item)}
                          role="switch"
                          aria-checked={item.isActive}
                          aria-label={`Ubah status aktif ${item.title}`}
                          className="inline-flex items-center gap-2 group disabled:opacity-60"
                        >
                          <span
                            className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                              item.isActive
                                ? 'bg-emerald-600 justify-end'
                                : 'bg-slate-300 dark:bg-slate-700 justify-start'
                            }`}
                          >
                            <span className="w-4 h-4 rounded-full bg-white shadow-sm block" />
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
                        </button>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Edit asesmen"
                            aria-label={`Edit ${item.title}`}
                            className="p-1.5 text-slate-500 hover:text-blue-700 dark:hover:text-blue-400 rounded-md hover:bg-white/60 dark:hover:bg-slate-800/60"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            title="Hapus asesmen"
                            aria-label={`Hapus ${item.title}`}
                            className="p-1.5 text-slate-500 hover:text-red-700 dark:hover:text-red-400 rounded-md hover:bg-white/60 dark:hover:bg-slate-800/60"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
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
            className="w-full max-w-lg glass-modal rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-300/45 dark:border-slate-700/45 pb-3">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                {editing ? 'Edit Asesmen' : 'Tambah Asesmen Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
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
                htmlFor="ass-title"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Judul Asesmen
              </label>
              <input
                id="ass-title"
                type="text"
                required
                maxLength={FIELD_LIMITS.ASSESSMENT_TITLE_MAX}
                placeholder="Contoh: UH 1 — Fungsi Kuadrat & Grafik"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="ass-category"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Kategori
                </label>
                <select
                  id="ass-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as AssessmentCategory)}
                  className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-lg"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="ass-due"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Tenggat Waktu (Opsional)
                </label>
                <input
                  id="ass-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="ass-url"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Link Asesmen (URL)
              </label>
              <input
                id="ass-url"
                type="url"
                required
                maxLength={FIELD_LIMITS.ASSESSMENT_URL_MAX}
                placeholder="https://forms.gle/... atau https://quizizz.com/..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Kelas Tujuan
                </span>
                {classes.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedClassIds(
                        selectedClassIds.length === classes.length
                          ? []
                          : classes.map((c) => c.id)
                      )
                    }
                    className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    {selectedClassIds.length === classes.length
                      ? 'Kosongkan'
                      : 'Pilih Semua Kelas'}
                  </button>
                )}
              </div>
              {classes.length === 0 ? (
                <p className="text-xs text-amber-700 dark:text-amber-300 glass-subtle border rounded-lg p-3">
                  Belum ada kelas tersedia. Tambahkan kelas terlebih dahulu di menu Kelas &amp; Pengguna.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 glass-subtle border rounded-lg p-3">
                  {classes.map((cls) => {
                    const checked = selectedClassIds.includes(cls.id);
                    return (
                      <label
                        key={cls.id}
                        className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleClassSelection(cls.id)}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                        />
                        <span className="truncate">{cls.name}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="ass-desc"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Petunjuk / Deskripsi (Opsional)
              </label>
              <textarea
                id="ass-desc"
                rows={3}
                maxLength={FIELD_LIMITS.ASSESSMENT_DESC_MAX}
                placeholder="Contoh: Kerjakan mandiri dalam waktu 45 menit, lalu klik Tandai Selesai."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <label className="flex items-center justify-between gap-3 p-3 glass-subtle border rounded-lg cursor-pointer">
              <div>
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  Aktifkan Asesmen
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Jika aktif, asesmen ini langsung muncul di dashboard Siswa kelas tujuan.
                </p>
              </div>
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium glass-input border text-slate-700 dark:text-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Asesmen'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Progress Detail Modal */}
      {progressModalItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 glass-scrim"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl glass-modal rounded-2xl p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between gap-3 border-b border-slate-300/45 dark:border-slate-700/45 pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  Progres Siswa
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {progressModalItem.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProgressModalItem(null)}
                aria-label="Tutup progres"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1">
              {modalProgressList.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Belum ada siswa yang membuka asesmen ini.
                </p>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3">Nama Siswa</th>
                      <th className="py-2.5 px-3">Kelas</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Dibuka</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                    {modalProgressList.map((p) => (
                      <tr key={p.studentUid}>
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                          {p.studentName}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                          {classMap.get(p.classId) || p.classId}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`font-medium ${
                              p.status === 'completed'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-blue-700 dark:text-blue-400'
                            }`}
                          >
                            {p.status === 'completed' ? 'Selesai' : 'Sudah Dibuka'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                          {p.openCount}×
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Asesmen?"
        description={`Asesmen "${deleteTarget?.title || ''}" beserta seluruh catatan progres siswa akan dihapus permanen.`}
        confirmLabel="Hapus Asesmen"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
