import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { BookOpen, ExternalLink, Printer, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { JournalRecapPanel } from '../../components/JournalRecapPanel';
import { printReport } from '../../lib/export';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { MathText } from '../../lib/math';
import type { AcademicSettings, Classroom, LearningJournal } from '../../types/lms';

interface PrincipalJournalsPageProps {
  classes: Classroom[];
  academicSettings?: AcademicSettings;
  appName?: string;
  headingPrefix?: string;
  subtitle?: string;
}

export function PrincipalJournalsPage({
  classes,
  academicSettings,
  appName = 'MathDesk',
  headingPrefix = 'Jurnal Kelas',
  subtitle = 'Pemantauan materi, metode pembelajaran, dan rekap jurnal per bulan serta per semester (read-only).',
}: PrincipalJournalsPageProps) {
  const [tab, setTab] = useState<'recap' | 'cards'>('recap');
  const [journals, setJournals] = useState<LearningJournal[]>([]);
  const [loading, setLoading] = useState(true);
  const [classFilter, setClassFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const load = async () => {
      if (!auth.currentUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const snap = await getDocs(
          query(
            collection(db, 'learning_journals'),
            orderBy('date', 'desc'),
            limit(300)
          )
        );
        if (!auth.currentUser) return;
        setJournals(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<LearningJournal, 'id'>),
          }))
        );
      } catch (error) {
        if (!auth.currentUser) return;
        handleFirestoreError(error, OperationType.LIST, 'learning_journals');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return journals.filter((j) => {
      if (classFilter !== 'all' && j.classId !== classFilter) return false;
      if (q) {
        const hay = `${j.topic} ${j.materialSummary || ''} ${j.classNotes || ''} ${j.className} ${j.learningMethod}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [journals, classFilter, searchQuery]);

  const activeFilterLabel =
    classFilter === 'all'
      ? 'Semua Kelas'
      : classes.find((c) => c.id === classFilter)?.name || 'Kelas Terpilih';

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100">
            {headingPrefix} — {activeFilterLabel}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 glass-track rounded-lg">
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
            <button
              type="button"
              onClick={() => setTab('cards')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'cards'
                  ? 'glass-tab-active'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Kartu Jurnal ({filtered.length})
            </button>
          </div>

          {tab === 'cards' && (
            <button
              type="button"
              onClick={printReport}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium glass-btn-dark rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="no-print flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari topik, ringkasan, atau metode..."
            className="w-full pl-8 pr-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400/70"
          />
        </div>

        <select
          aria-label="Filter kelas jurnal"
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border rounded-lg"
        >
          <option value="all">Semua Kelas ({journals.length})</option>
          {classes.map((cls) => (
            <option key={cls.id} value={cls.id}>
              {cls.name}
            </option>
          ))}
        </select>
      </div>

      {tab === 'recap' ? (
        <JournalRecapPanel
          scopeLabel={activeFilterLabel}
          journals={filtered}
          academicSettings={academicSettings}
          appName={appName}
          loading={loading}
        />
      ) : (
        <>
          {/* Print-only heading */}
          <div className="hidden print:block pb-2 border-b border-slate-300">
            <h2 className="font-display text-lg font-bold text-navy-900 print:text-black">
              Laporan Jurnal Kelas — {activeFilterLabel}
            </h2>
            <p className="text-xs text-slate-600">Total {filtered.length} jurnal ditampilkan</p>
          </div>

          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-32 glass-panel rounded-xl animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="glass-panel rounded-xl p-10 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {journals.length === 0
                  ? 'Belum ada jurnal pembelajaran tercatat.'
                  : 'Tidak ada jurnal yang sesuai dengan filter.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filtered.map((j) => (
                <article key={j.id} className="glass-panel rounded-xl p-6 space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold px-2 py-0.5 rounded bg-amber-500/12 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300">
                      {j.className}
                    </span>
                    <span className="tabular-nums font-medium text-navy-700 dark:text-slate-200">
                      {j.date}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Jam {j.lessonHours}</span>
                    <span aria-hidden="true">·</span>
                    <span>{j.learningMethod}</span>
                  </div>
                  <h2 className="font-display text-lg font-semibold text-navy-900 dark:text-slate-100">
                    <MathText content={j.topic} />
                  </h2>
                  {j.materialSummary && (
                    <div className="text-sm text-navy-700 dark:text-slate-300">
                      <MathText content={j.materialSummary} />
                    </div>
                  )}
                  {j.classNotes && (
                    <div className="p-3 glass-subtle border border-slate-300/45 dark:border-slate-700/45 rounded-lg text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-semibold text-navy-700 dark:text-slate-200">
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
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline"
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
    </div>
  );
}
