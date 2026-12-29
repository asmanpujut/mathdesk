import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { BookOpen, ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { JournalRecapPanel } from '../../components/JournalRecapPanel';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { MathText } from '../../lib/math';
import type { AcademicSettings, Classroom, LearningJournal } from '../../types/lms';

interface HomeroomJournalsPageProps {
  classes: Classroom[];
  academicSettings?: AcademicSettings;
  appName?: string;
}

export function HomeroomJournalsPage({
  classes,
  academicSettings,
  appName = 'MathDesk',
}: HomeroomJournalsPageProps) {
  const { effectiveClassId } = useAuth();
  const [tab, setTab] = useState<'recap' | 'cards'>('recap');
  const [journals, setJournals] = useState<LearningJournal[]>([]);
  const [loading, setLoading] = useState(true);

  const className = classes.find((c) => c.id === effectiveClassId)?.name || 'Kelas Perwalian';

  useEffect(() => {
    const load = async () => {
      if (!effectiveClassId || !auth.currentUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const snap = await getDocs(
          query(
            collection(db, 'learning_journals'),
            where('classId', '==', effectiveClassId),
            limit(150)
          )
        );
        if (!auth.currentUser) return;
        setJournals(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<LearningJournal, 'id'>) }))
            .sort((a, b) => b.date.localeCompare(a.date))
        );
      } catch (error) {
        if (!auth.currentUser) return;
        handleFirestoreError(error, OperationType.LIST, 'learning_journals');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [effectiveClassId]);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Jurnal Pembelajaran Matematika — {className}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Pantauan dan rekap materi, metode pembelajaran, serta catatan kelas per bulan dan per semester (read-only).
          </p>
        </div>

        <div className="inline-flex p-1 glass-track rounded-lg self-start sm:self-auto">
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
            Kartu Jurnal ({journals.length})
          </button>
        </div>
      </div>

      {tab === 'recap' ? (
        <JournalRecapPanel
          scopeLabel={className}
          journals={journals}
          academicSettings={academicSettings}
          appName={appName}
          loading={loading}
        />
      ) : loading ? (
        <div className="h-32 glass-panel rounded-xl animate-pulse" />
      ) : journals.length === 0 ? (
        <div className="glass-panel rounded-xl p-10 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Belum ada jurnal pembelajaran untuk kelas ini.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {journals.map((j) => (
            <article key={j.id} className="glass-panel rounded-xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="tabular-nums font-medium text-slate-700 dark:text-slate-200">{j.date}</span>
                <span aria-hidden="true">·</span>
                <span>Jam {j.lessonHours}</span>
                <span aria-hidden="true">·</span>
                <span>{j.learningMethod}</span>
              </div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                <MathText content={j.topic} />
              </h2>
              {j.materialSummary && (
                <div className="text-sm text-slate-700 dark:text-slate-300">
                  <MathText content={j.materialSummary} />
                </div>
              )}
              {j.classNotes && (
                <div className="p-3 glass-subtle border border-slate-300/45 dark:border-slate-700/45 rounded-lg text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">Catatan Kelas: </span>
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
    </div>
  );
}
