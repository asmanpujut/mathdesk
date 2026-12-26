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
  where,
} from 'firebase/firestore';
import { BookOpen, Check, ExternalLink, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { JournalRecapPanel } from '../../components/JournalRecapPanel';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { LATEX_SNIPPETS, MathText } from '../../lib/math';
import {
  FIELD_LIMITS,
  type AcademicSettings,
  type Classroom,
  type JournalAttachment,
  type LearningJournal,
} from '../../types/lms';

interface AdminJournalsPageProps {
  classes: Classroom[];
  academicSettings?: AcademicSettings;
  appName?: string;
}

export function AdminJournalsPage({
  classes,
  academicSettings,
  appName = 'MathDesk',
}: AdminJournalsPageProps) {
  const { profile } = useAuth();
  const [tab, setTab] = useState<'list' | 'recap'>('list');
  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [journals, setJournals] = useState<LearningJournal[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [classId, setClassId] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lessonHours, setLessonHours] = useState('1 - 2');
  const [topic, setTopic] = useState('');
  const [learningMethod, setLearningMethod] = useState('Problem Based Learning');
  const [materialSummary, setMaterialSummary] = useState('');
  const [classNotes, setClassNotes] = useState('');
  const [attachmentTitle, setAttachmentTitle] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [attachments, setAttachments] = useState<JournalAttachment[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [deletingJournal, setDeletingJournal] = useState<LearningJournal | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!classId && classes.length > 0) {
      setClassId(classes[0].id);
    }
  }, [classes, classId]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const loadJournals = async () => {
    if (!auth.currentUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const q =
        filterClassId === 'all'
          ? query(collection(db, 'learning_journals'), orderBy('date', 'desc'), limit(200))
          : query(
              collection(db, 'learning_journals'),
              where('classId', '==', filterClassId),
              limit(200)
            );
      const snap = await getDocs(q);
      if (!auth.currentUser) return;
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<LearningJournal, 'id'>) }))
        .sort((a, b) => b.date.localeCompare(a.date));
      setJournals(list);
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, 'learning_journals');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadJournals();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterClassId]);

  const resetForm = () => {
    setEditingId(null);
    setDate(new Date().toISOString().slice(0, 10));
    setLessonHours('1 - 2');
    setTopic('');
    setLearningMethod('Problem Based Learning');
    setMaterialSummary('');
    setClassNotes('');
    setAttachments([]);
    setAttachmentTitle('');
    setAttachmentUrl('');
  };

  const handleAddAttachment = () => {
    if (!attachmentTitle.trim() || !attachmentUrl.trim()) return;
    if (attachments.length >= 10) return;
    setAttachments((prev) => [
      ...prev,
      { title: attachmentTitle.trim(), url: attachmentUrl.trim(), type: 'link' },
    ]);
    setAttachmentTitle('');
    setAttachmentUrl('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!classId || !topic.trim() || !profile?.uid) return;
    setSaving(true);
    const cls = classes.find((c) => c.id === classId);
    const wasEditing = Boolean(editingId);

    try {
      if (editingId) {
        await updateDoc(doc(db, 'learning_journals', editingId), {
          classId,
          className: cls?.name || classId,
          date,
          lessonHours: lessonHours.trim().slice(0, 40),
          topic: topic.trim().slice(0, FIELD_LIMITS.TOPIC_MAX),
          learningMethod: learningMethod.trim().slice(0, 120),
          materialSummary: materialSummary.trim().slice(0, FIELD_LIMITS.SUMMARY_MAX),
          classNotes: classNotes.trim().slice(0, FIELD_LIMITS.NOTES_MAX),
          attachments,
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, 'learning_journals'), {
          classId,
          className: cls?.name || classId,
          date,
          lessonHours: lessonHours.trim().slice(0, 40),
          topic: topic.trim().slice(0, FIELD_LIMITS.TOPIC_MAX),
          learningMethod: learningMethod.trim().slice(0, 120),
          materialSummary: materialSummary.trim().slice(0, FIELD_LIMITS.SUMMARY_MAX),
          classNotes: classNotes.trim().slice(0, FIELD_LIMITS.NOTES_MAX),
          attachments,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      resetForm();
      setShowForm(false);
      await loadJournals();
      showNotice(
        wasEditing
          ? 'Jurnal pembelajaran berhasil diperbarui.'
          : 'Jurnal pembelajaran baru berhasil disimpan.'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'learning_journals');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (j: LearningJournal) => {
    setEditingId(j.id);
    setClassId(j.classId);
    setDate(j.date);
    setLessonHours(j.lessonHours);
    setTopic(j.topic);
    setLearningMethod(j.learningMethod);
    setMaterialSummary(j.materialSummary || '');
    setClassNotes(j.classNotes || '');
    setAttachments(j.attachments || []);
    setTab('list');
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmDelete = async () => {
    if (!deletingJournal) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'learning_journals', deletingJournal.id));
      setDeletingJournal(null);
      await loadJournals();
      showNotice('Jurnal pembelajaran berhasil dihapus.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `learning_journals/${deletingJournal.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const filteredJournals = journals.filter((j) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      j.topic.toLowerCase().includes(q) ||
      (j.materialSummary || '').toLowerCase().includes(q) ||
      (j.classNotes || '').toLowerCase().includes(q) ||
      j.className.toLowerCase().includes(q) ||
      j.learningMethod.toLowerCase().includes(q)
    );
  });

  const activeClassLabel =
    filterClassId === 'all'
      ? 'Semua Kelas'
      : classes.find((c) => c.id === filterClassId)?.name || 'Kelas Terpilih';

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Jurnal Pembelajaran Kelas
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Catat, perbarui, hapus, serta rekap materi matematika per bulan dan per semester.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari topik materi..."
              className="pl-8 pr-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-lg w-44 sm:w-52"
            />
          </div>

          <select
            aria-label="Filter kelas jurnal"
            value={filterClassId}
            onChange={(e) => setFilterClassId(e.target.value)}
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
            <button
              type="button"
              onClick={() => setTab('list')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'list'
                  ? 'glass-tab-active'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Daftar Jurnal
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
              Rekap Jurnal
            </button>
          </div>

          {tab === 'list' && (
            <button
              type="button"
              onClick={() => {
                if (showForm) {
                  resetForm();
                  setShowForm(false);
                } else {
                  resetForm();
                  setShowForm(true);
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{showForm ? 'Tutup Form' : 'Tulis Jurnal'}</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="no-print px-4 py-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {tab === 'recap' ? (
        <JournalRecapPanel
          scopeLabel={activeClassLabel}
          journals={filteredJournals}
          academicSettings={academicSettings}
          appName={appName}
          loading={loading}
        />
      ) : (
        <>
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="glass-panel rounded-xl p-6 space-y-5"
        >
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {editingId ? 'Edit Jurnal Pembelajaran' : 'Catat Jurnal Pembelajaran Baru'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Kelas
              </label>
              <select
                required
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tanggal
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Jam Pelajaran
              </label>
              <input
                type="text"
                required
                placeholder="Mis. 1 - 2"
                value={lessonHours}
                onChange={(e) => setLessonHours(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Metode Belajar
              </label>
              <input
                type="text"
                required
                value={learningMethod}
                onChange={(e) => setLearningMethod(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Topik / Materi Matematika (Gunakan $...$ untuk rumus LaTeX)
            </label>
            <input
              type="text"
              required
              placeholder="Contoh: Integral Tentu $\int_a^b f(x)\,dx$"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg font-mono"
            />
            {topic && (
              <div className="px-3 py-2 glass-subtle border border-slate-300/45 dark:border-slate-700/45 rounded-lg text-sm">
                <span className="text-xs text-slate-500 dark:text-slate-400 mr-2">Pratinjau:</span>
                <MathText content={topic} />
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Ringkasan Materi untuk Siswa
              </label>
              <div className="flex flex-wrap gap-1.5">
                {LATEX_SNIPPETS.slice(0, 5).map((snip) => (
                  <button
                    key={snip.label}
                    type="button"
                    onClick={() => setMaterialSummary((p) => (p ? `${p} ${snip.code}` : snip.code))}
                    className="px-2 py-1 text-[11px] font-medium bg-slate-200/55 dark:bg-slate-800/55 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded"
                  >
                    + {snip.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <textarea
                rows={4}
                placeholder="Penjelasan konsep atau rumus inti..."
                value={materialSummary}
                onChange={(e) => setMaterialSummary(e.target.value)}
                className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg font-mono"
              />
              <div className="p-3 glass-subtle border border-slate-300/45 dark:border-slate-700/45 rounded-lg text-sm text-slate-800 dark:text-slate-200 overflow-y-auto min-h-[100px]">
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">Pratinjau KaTeX:</p>
                {materialSummary ? (
                  <MathText content={materialSummary} />
                ) : (
                  <span className="text-xs text-slate-400">Ketik ringkasan untuk melihat rumus...</span>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Catatan Kejadian di Kelas
            </label>
            <textarea
              rows={2}
              placeholder="Catatan keaktifan kelas, siswa perlu pendampingan, dll."
              value={classNotes}
              onChange={(e) => setClassNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Lampiran Tautan Materi / Tugas
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder="Judul tautan (mis. LKPD Bab 3)"
                value={attachmentTitle}
                onChange={(e) => setAttachmentTitle(e.target.value)}
                className="flex-1 px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
              />
              <input
                type="url"
                placeholder="https://..."
                value={attachmentUrl}
                onChange={(e) => setAttachmentUrl(e.target.value)}
                className="flex-1 px-3 py-2 text-sm glass-input text-slate-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
              />
              <button
                type="button"
                onClick={handleAddAttachment}
                className="px-4 py-2 text-xs font-medium bg-slate-200/55 dark:bg-slate-800/55 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-lg whitespace-nowrap"
              >
                + Tambah Link
              </button>
            </div>
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {attachments.map((att, idx) => (
                  <div
                    key={idx}
                    className="inline-flex items-center gap-2 px-3 py-1 bg-slate-200/55 dark:bg-slate-800/55 rounded-md text-xs text-slate-700 dark:text-slate-200"
                  >
                    <span>{att.title}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-red-700 dark:text-red-400 font-medium"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 glass-input border rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Jurnal'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-32 glass-panel rounded-xl animate-pulse"
            />
          ))}
        </div>
      ) : filteredJournals.length === 0 ? (
        <div className="glass-panel rounded-xl p-10 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {journals.length === 0
              ? 'Belum ada catatan jurnal pembelajaran.'
              : 'Tidak ada jurnal yang sesuai dengan pencarian Anda.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredJournals.map((j) => (
            <article
              key={j.id}
              className="glass-panel rounded-xl p-6 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-blue-700 dark:text-blue-400">
                      {j.className}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{j.date}</span>
                    <span aria-hidden="true">·</span>
                    <span>Jam {j.lessonHours}</span>
                    <span aria-hidden="true">·</span>
                    <span>{j.learningMethod}</span>
                  </div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                    <MathText content={j.topic} />
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleEdit(j)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300/55 dark:border-slate-700/55 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingJournal(j)}
                    aria-label="Hapus jurnal"
                    className="p-1.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {j.materialSummary && (
                <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  <MathText content={j.materialSummary} />
                </div>
              )}

              {j.classNotes && (
                <div className="p-3 glass-subtle border border-slate-300/45 dark:border-slate-700/45 rounded-lg text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Catatan Kelas:{' '}
                  </span>
                  {j.classNotes}
                </div>
              )}

              {j.attachments && j.attachments.length > 0 && (
                <div className="flex flex-wrap gap-3 pt-1">
                  {j.attachments.map((att, idx) => (
                    <a
                      key={idx}
                      href={att.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{att.title}</span>
                    </a>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(deletingJournal)}
        busy={deleting}
        title="Hapus Jurnal Pembelajaran?"
        description={
          deletingJournal
            ? `Jurnal kelas ${deletingJournal.className} tanggal ${deletingJournal.date} akan dihapus secara permanen.`
            : ''
        }
        onCancel={() => setDeletingJournal(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
