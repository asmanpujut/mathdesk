import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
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
  Search,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  formatDocumentPhaseLabel,
  normalizeDocumentCategory,
  normalizeDocumentPhase,
  type AcademicSettings,
  type AdminDocument,
  type AdminDocumentActiveCategory,
  type AdminDocumentPhase,
  type AdminDocumentSemester,
} from '../../types/lms';

interface PrincipalDocumentsPageProps {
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

export function PrincipalDocumentsPage({ academicSettings }: PrincipalDocumentsPageProps) {
  const [docs, setDocs] = useState<AdminDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | AdminDocumentActiveCategory>('all');
  const [gradeFilter, setGradeFilter] = useState<'all' | AdminDocumentPhase>('all');
  const [semesterFilter, setSemesterFilter] = useState<'all' | AdminDocumentSemester>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const loadDocuments = async () => {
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
    };
    loadDocuments();
  }, []);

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100">
          Berkas Administrasi Guru
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Akses read-only tautan Google Drive perangkat pembelajaran · Semester{' '}
          {academicSettings.activeSemester} · TA {academicSettings.academicYear}
        </p>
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

      {/* Documents Table (Read-Only) */}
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
                ? 'Belum ada berkas administrasi yang dibagikan guru.'
                : 'Tidak ada berkas yang sesuai dengan filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 min-w-[240px]">Judul Berkas</th>
                  <th className="py-3 px-4 min-w-[150px]">Kategori</th>
                  <th className="py-3 px-4 min-w-[140px]">Fase &amp; Periode</th>
                  <th className="py-3 px-4 min-w-[170px]">Tautan Google Drive</th>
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
                          aria-label={`Salin link ${item.title}`}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-navy-900 dark:hover:text-slate-100 rounded border border-slate-300/60 dark:border-slate-700/60 hover:bg-white/60 dark:hover:bg-slate-800/60"
                        >
                          {copiedId === item.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              <span>Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Salin</span>
                            </>
                          )}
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
    </div>
  );
}
