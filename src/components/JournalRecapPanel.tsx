import {
  BookOpen,
  CalendarRange,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Layers,
  Printer,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { printReport } from '../lib/export';
import {
  computeJournalPeriodRecap,
  exportJournalRecapCSV,
  exportJournalRecapExcel,
  exportJournalRecapPDF,
  getAvailableJournalAcademicYears,
  getAvailableJournalMonthOptions,
  parseLessonHoursCount,
  type JournalRecapMode,
} from '../lib/journalRecap';
import { MathText } from '../lib/math';
import type { AcademicSettings, LearningJournal, SemesterType } from '../types/lms';

interface JournalRecapPanelProps {
  scopeLabel: string;
  journals: LearningJournal[];
  academicSettings?: AcademicSettings;
  appName?: string;
  loading?: boolean;
}

const DEFAULT_ACADEMIC: AcademicSettings = {
  activeSemester: 'Ganjil',
  academicYear: '2026/2027',
};

export function JournalRecapPanel({
  scopeLabel,
  journals,
  academicSettings = DEFAULT_ACADEMIC,
  appName = 'MathDesk',
  loading = false,
}: JournalRecapPanelProps) {
  const [mode, setMode] = useState<JournalRecapMode>('monthly');
  const [selectedSemester, setSelectedSemester] = useState<SemesterType>(
    academicSettings.activeSemester
  );
  const [selectedAcademicYear, setSelectedAcademicYear] = useState<string>(
    academicSettings.academicYear
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [showSummaryExcerpt, setShowSummaryExcerpt] = useState(false);

  useEffect(() => {
    setSelectedSemester(academicSettings.activeSemester);
    setSelectedAcademicYear(academicSettings.academicYear);
  }, [academicSettings.activeSemester, academicSettings.academicYear]);

  const academicYearOptions = useMemo(
    () => getAvailableJournalAcademicYears(academicSettings.academicYear, journals),
    [academicSettings.academicYear, journals]
  );

  const monthOptions = useMemo(
    () => getAvailableJournalMonthOptions(journals, selectedSemester, selectedAcademicYear),
    [journals, selectedSemester, selectedAcademicYear]
  );

  useEffect(() => {
    const latestWithEntries = monthOptions.find((m) => m.entryCount > 0);
    if (latestWithEntries) {
      setSelectedMonth(latestWithEntries.monthKey);
    } else if (!monthOptions.some((m) => m.monthKey === selectedMonth)) {
      const nowKey = new Date().toISOString().slice(0, 7);
      setSelectedMonth(
        monthOptions.some((m) => m.monthKey === nowKey)
          ? nowKey
          : monthOptions[0]?.monthKey || nowKey
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeLabel, journals.length]);

  const recap = useMemo(
    () =>
      computeJournalPeriodRecap(journals, {
        mode,
        selectedMonth,
        selectedSemester,
        selectedAcademicYear,
      }),
    [journals, mode, selectedMonth, selectedSemester, selectedAcademicYear]
  );

  const hasDataForExport = recap.totals.entryCount > 0;

  return (
    <div className="space-y-4">
      {/* Controls & Export Bar */}
      <div className="no-print glass-panel rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Mode Switcher & Period Filters */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex p-1 glass-track rounded-lg">
              {(
                [
                  { id: 'monthly', label: 'Per Bulan' },
                  { id: 'semester', label: 'Per Semester' },
                  { id: 'all', label: 'Semua' },
                ] as { id: JournalRecapMode; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === item.id
                      ? 'glass-tab-active'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {mode === 'monthly' && (
              <select
                aria-label="Pilih bulan rekap jurnal"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium glass-input text-slate-900 dark:text-slate-100 border rounded-lg"
              >
                {monthOptions.map((m) => (
                  <option key={m.monthKey} value={m.monthKey}>
                    {m.label} ({m.entryCount} jurnal)
                  </option>
                ))}
              </select>
            )}

            {mode === 'semester' && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex p-0.5 glass-track rounded-lg">
                  {(['Ganjil', 'Genap'] as SemesterType[]).map((sem) => (
                    <button
                      key={sem}
                      type="button"
                      onClick={() => setSelectedSemester(sem)}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        selectedSemester === sem
                          ? 'glass-tab-active'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {sem}
                    </button>
                  ))}
                </div>
                <select
                  aria-label="Pilih tahun ajaran rekap jurnal"
                  value={selectedAcademicYear}
                  onChange={(e) => setSelectedAcademicYear(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium glass-input text-slate-900 dark:text-slate-100 border rounded-lg tabular-nums"
                >
                  {academicYearOptions.map((ay) => (
                    <option key={ay} value={ay}>
                      TA {ay}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {mode === 'all' && (
              <span className="text-xs text-slate-600 dark:text-slate-400">
                Akumulasi seluruh <strong className="tabular-nums">{recap.totals.entryCount}</strong> jurnal tercatat
              </span>
            )}

            {hasDataForExport && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showSummaryExcerpt}
                  onChange={(e) => setShowSummaryExcerpt(e.target.checked)}
                  className="rounded border-slate-300 text-amber-500 focus:ring-amber-400/70"
                />
                <span>Ringkasan materi</span>
              </label>
            )}
          </div>

          {/* Export Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!hasDataForExport}
              onClick={() => exportJournalRecapCSV(scopeLabel, recap)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-slate-800 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              disabled={!hasDataForExport}
              onClick={() => exportJournalRecapExcel(scopeLabel, recap)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-slate-800 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              disabled={!hasDataForExport}
              onClick={() => exportJournalRecapPDF(scopeLabel, recap, appName)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-btn-dark rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Unduh PDF</span>
            </button>
            <button
              type="button"
              disabled={!hasDataForExport}
              onClick={printReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-slate-800 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak</span>
            </button>
          </div>
        </div>
      </div>

      {/* Print-only Header */}
      <div className="hidden print:block pb-2 border-b border-slate-300">
        <h2 className="font-display text-lg font-bold text-slate-900">
          Rekapitulasi Jurnal Pembelajaran Kelas — {scopeLabel}
        </h2>
        <p className="text-xs text-slate-600">
          {recap.periodLabel} · {recap.totals.entryCount} jurnal · {recap.totals.totalJp} estimasi
          JP · {recap.totals.uniqueClasses} kelas
        </p>
      </div>

      {/* KPI Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-panel rounded-xl p-4 flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Jurnal</p>
            <p className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
              {recap.totals.entryCount}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {recap.periodLabel}
            </p>
          </div>
          <BookOpen className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
        </div>

        <div className="glass-panel rounded-xl p-4 flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Estimasi JP</p>
            <p className="font-display text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
              {recap.totals.totalJp}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              jam pelajaran terlaksana
            </p>
          </div>
          <Clock className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        </div>

        <div className="glass-panel rounded-xl p-4 flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Kelas Tercatat</p>
            <p className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
              {recap.totals.uniqueClasses}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {recap.totals.withAttachmentsCount} jurnal berlampiran
            </p>
          </div>
          <Layers className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
        </div>

        <div className="glass-panel rounded-xl p-4 flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Metode Belajar</p>
            <p className="font-display text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1">
              {recap.totals.uniqueMethods}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {recap.totals.withNotesCount} jurnal bercatatan
            </p>
          </div>
          <Sparkles className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        </div>
      </div>

      {/* Semester 6-Month Summary Strip */}
      {mode === 'semester' && (
        <div className="no-print space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 px-0.5">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CalendarRange className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              Ringkasan 6 Bulan — Klik bulan untuk melihat rincian jurnal
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {recap.monthlySummary.map((ms) => (
              <button
                key={ms.monthKey}
                type="button"
                onClick={() => {
                  setSelectedMonth(ms.monthKey);
                  setMode('monthly');
                }}
                className="glass-panel rounded-xl p-3 text-left transition-transform hover:-translate-y-0.5 hover:border-amber-500/50 dark:hover:border-amber-400/50"
              >
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {ms.fullLabel}
                </p>
                <p
                  className={`font-display text-lg font-bold tabular-nums mt-1 ${
                    ms.entryCount === 0
                      ? 'text-slate-400 dark:text-slate-500'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {ms.entryCount} <span className="text-xs font-normal">jurnal</span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                  {ms.totalJp} JP · {ms.classCount} kelas
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Class Breakdown Table (when multiple classes present) */}
      {!loading && recap.classSummary.length > 1 && (
        <div className="glass-panel rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-300/45 dark:border-slate-700/45">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Ringkasan per Kelas — {recap.periodLabel}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 font-medium text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-4">Kelas</th>
                  <th className="py-2.5 px-4 text-right">Jumlah Jurnal</th>
                  <th className="py-2.5 px-4 text-right">Estimasi JP</th>
                  <th className="py-2.5 px-4">Metode Pembelajaran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                {recap.classSummary.map((cs) => (
                  <tr
                    key={cs.classId}
                    className="hover:bg-white/45 dark:hover:bg-slate-800/35"
                  >
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {cs.className}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-amber-700 dark:text-amber-400 font-medium">
                      {cs.entryCount}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-slate-700 dark:text-slate-200">
                      {cs.totalJp} JP
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                      {cs.methods.join(', ') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Main Recap Table */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-300/45 dark:border-slate-700/45 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Rekapitulasi Jurnal Kelas — {scopeLabel}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {recap.periodLabel} · {recap.totals.entryCount} entri · {recap.totals.totalJp} estimasi JP
            </p>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Memuat data jurnal...
          </div>
        ) : recap.filteredJournals.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <BookOpen className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Belum ada catatan jurnal pada periode <strong>{recap.periodLabel}</strong>.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-3 text-center w-10">No</th>
                  <th className="py-3 px-3 whitespace-nowrap">Tanggal</th>
                  <th className="py-3 px-3 whitespace-nowrap">Kelas</th>
                  <th className="py-3 px-3 whitespace-nowrap text-center">Jam (JP)</th>
                  <th className="py-3 px-4 min-w-[220px]">Topik / Materi</th>
                  <th className="py-3 px-3 min-w-[140px]">Metode</th>
                  <th className="py-3 px-4 min-w-[180px]">Catatan &amp; Lampiran</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                {recap.filteredJournals.map((j, idx) => {
                  const jp = parseLessonHoursCount(j.lessonHours);
                  return (
                    <tr
                      key={j.id}
                      className="hover:bg-white/45 dark:hover:bg-slate-800/35 align-top"
                    >
                      <td className="py-3 px-3 text-center tabular-nums text-xs text-slate-500 dark:text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3 tabular-nums text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {j.date}
                      </td>
                      <td className="py-3 px-3 text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                        {j.className}
                      </td>
                      <td className="py-3 px-3 text-center text-xs tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-200">
                        <div>{j.lessonHours}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {jp} JP
                        </div>
                      </td>
                      <td className="py-3 px-4 space-y-1.5">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                          <MathText content={j.topic} />
                        </div>
                        {showSummaryExcerpt && j.materialSummary && (
                          <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            <MathText content={j.materialSummary} />
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300">
                        {j.learningMethod}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
                        <div>{(j.classNotes || '').trim() || '—'}</div>
                        {j.attachments && j.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {j.attachments.map((att, attIdx) => (
                              <a
                                key={attIdx}
                                href={att.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:underline"
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                <span>{att.title}</span>
                              </a>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>

              <tfoot>
                <tr className="glass-subtle border-t border-slate-300/60 dark:border-slate-700/60 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <td className="py-3 px-3" />
                  <td className="py-3 px-3 whitespace-nowrap">TOTAL</td>
                  <td className="py-3 px-3 whitespace-nowrap tabular-nums">
                    {recap.totals.uniqueClasses} kelas
                  </td>
                  <td className="py-3 px-3 text-center tabular-nums">
                    {recap.totals.totalJp} JP
                  </td>
                  <td className="py-3 px-4 tabular-nums">
                    {recap.totals.entryCount} entri jurnal
                  </td>
                  <td className="py-3 px-3 tabular-nums">
                    {recap.totals.uniqueMethods} metode
                  </td>
                  <td className="py-3 px-4 tabular-nums">
                    {recap.totals.withNotesCount} bercatatan
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
