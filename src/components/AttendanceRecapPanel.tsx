import {
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Users,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  computeAttendancePeriodRecap,
  exportAttendanceRecapCSV,
  exportAttendanceRecapExcel,
  exportAttendanceRecapPDF,
  getAvailableAcademicYears,
  getAvailableMonthOptions,
  statusCode,
  type AttendanceRecapMode,
} from '../lib/attendanceRecap';
import { useAuth } from '../contexts/AuthContext';
import { printReport } from '../lib/export';
import { resolveMathTeacherInfo } from '../lib/pdfPrintHelpers';
import { PrintHeaderBlock, PrintSignatureBlock } from './PrintReportChrome';
import type {
  AcademicSettings,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  ClassStudent,
  SemesterType,
} from '../types/lms';

interface AttendanceRecapPanelProps {
  className: string;
  students: ClassStudent[];
  sessions: AttendanceSession[];
  records: AttendanceRecord[];
  academicSettings?: AcademicSettings;
  appName?: string;
  loading?: boolean;
  lowThreshold?: number;
}

const DEFAULT_ACADEMIC: AcademicSettings = {
  activeSemester: 'Ganjil',
  academicYear: '2026/2027',
};

function matrixStatusClass(status: AttendanceStatus | undefined): string {
  if (status === 'Hadir') return 'text-emerald-700 dark:text-emerald-400 font-semibold';
  if (status === 'Sakit') return 'text-amber-700 dark:text-amber-400 font-semibold';
  if (status === 'Izin') return 'text-sky-700 dark:text-sky-400 font-semibold';
  if (status === 'Alpa') return 'text-red-700 dark:text-red-400 font-bold';
  return 'text-slate-400 dark:text-slate-500';
}

export function AttendanceRecapPanel({
  className,
  students,
  sessions,
  records,
  academicSettings = DEFAULT_ACADEMIC,
  appName = 'MathDesk',
  loading = false,
  lowThreshold = 85,
}: AttendanceRecapPanelProps) {
  const { profile } = useAuth();
  const mathTeacher = resolveMathTeacherInfo(profile, academicSettings);
  const [mode, setMode] = useState<AttendanceRecapMode>('monthly');
  const [selectedSemester, setSelectedSemester] = useState<SemesterType>(
    academicSettings.activeSemester
  );
  const [selectedAcademicYear, setSelectedAcademicYear] = useState<string>(
    academicSettings.academicYear
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [showMeetingMatrix, setShowMeetingMatrix] = useState(true);

  useEffect(() => {
    setSelectedSemester(academicSettings.activeSemester);
    setSelectedAcademicYear(academicSettings.academicYear);
  }, [academicSettings.activeSemester, academicSettings.academicYear]);

  const academicYearOptions = useMemo(
    () => getAvailableAcademicYears(academicSettings.academicYear, sessions),
    [academicSettings.academicYear, sessions]
  );

  const monthOptions = useMemo(
    () => getAvailableMonthOptions(sessions, selectedSemester, selectedAcademicYear),
    [sessions, selectedSemester, selectedAcademicYear]
  );

  // Pick the most recent month that actually has sessions when class/sessions change
  useEffect(() => {
    const latestWithSessions = monthOptions.find((m) => m.sessionCount > 0);
    if (latestWithSessions) {
      setSelectedMonth(latestWithSessions.monthKey);
    } else if (!monthOptions.some((m) => m.monthKey === selectedMonth)) {
      const nowKey = new Date().toISOString().slice(0, 7);
      setSelectedMonth(monthOptions.some((m) => m.monthKey === nowKey) ? nowKey : monthOptions[0]?.monthKey || nowKey);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [className, sessions.length]);

  const recap = useMemo(
    () =>
      computeAttendancePeriodRecap(students, sessions, records, {
        mode,
        selectedMonth,
        selectedSemester,
        selectedAcademicYear,
      }),
    [students, sessions, records, mode, selectedMonth, selectedSemester, selectedAcademicYear]
  );

  // Default matrix visibility ON only when meeting count fits comfortably
  useEffect(() => {
    if (mode === 'monthly') {
      setShowMeetingMatrix(recap.meetingColumns.length > 0 && recap.meetingColumns.length <= 12);
    }
  }, [mode, selectedMonth, className, recap.meetingColumns.length]);

  const hasDataForExport = students.length > 0;
  const showMatrixCols = mode === 'monthly' && showMeetingMatrix && recap.meetingColumns.length > 0;

  return (
    <div className="space-y-4">
      {/* Controls & Export Bar */}
      <div className="no-print glass-panel rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Mode Switcher */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex p-1 glass-track rounded-lg">
              {(
                [
                  { id: 'monthly', label: 'Per Bulan' },
                  { id: 'semester', label: 'Per Semester' },
                  { id: 'all', label: 'Semua' },
                ] as { id: AttendanceRecapMode; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === item.id
                      ? 'glass-tab-active'
                      : 'text-slate-600 dark:text-slate-400 hover:text-navy-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {mode === 'monthly' && (
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Pilih bulan rekap"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium glass-input text-navy-900 dark:text-slate-100 border rounded-lg"
                >
                  {monthOptions.map((m) => (
                    <option key={m.monthKey} value={m.monthKey}>
                      {m.label} ({m.sessionCount} sesi)
                    </option>
                  ))}
                </select>

                {recap.meetingColumns.length > 0 && (
                  <label className="inline-flex items-center gap-2 text-xs text-navy-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showMeetingMatrix}
                      onChange={(e) => setShowMeetingMatrix(e.target.checked)}
                      className="rounded border-slate-300 text-amber-500 focus:ring-amber-400/70"
                    />
                    <span>Rincian pertemuan</span>
                  </label>
                )}
              </div>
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
                  aria-label="Pilih tahun ajaran"
                  value={selectedAcademicYear}
                  onChange={(e) => setSelectedAcademicYear(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium glass-input text-navy-900 dark:text-slate-100 border rounded-lg tabular-nums"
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
                Akumulasi seluruh <strong className="tabular-nums">{recap.totals.sessionCount}</strong> pertemuan tercatat
              </span>
            )}
          </div>

          {/* Export Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!hasDataForExport}
              onClick={() => exportAttendanceRecapCSV(className, recap)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-navy-800 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              disabled={!hasDataForExport}
              onClick={() => exportAttendanceRecapExcel(className, recap)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-navy-800 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              disabled={!hasDataForExport}
              onClick={() =>
                exportAttendanceRecapPDF(className, recap, appName, {
                  teacherName: mathTeacher.name,
                  teacherNip: mathTeacher.nip,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-btn-dark rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Unduh PDF</span>
            </button>
            <button
              type="button"
              disabled={!hasDataForExport}
              onClick={printReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-navy-800 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak</span>
            </button>
          </div>
        </div>
      </div>

      {/* Print-only Header */}
      <PrintHeaderBlock
        title="Rekapitulasi Absensi Siswa"
        subtitle={`Mata Pelajaran: Matematika · Kelas ${className} · ${recap.periodLabel}`}
        metaLine={`Total Pertemuan: ${recap.totals.sessionCount} · Jumlah Siswa: ${students.length} · Rata-rata Kehadiran: ${
          recap.totals.avgPct !== null ? `${recap.totals.avgPct}%` : '—'
        }`}
      />

      {/* KPI Tiles */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-panel rounded-xl p-4 flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Pertemuan</p>
            <p className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100 tabular-nums mt-1">
              {recap.totals.sessionCount}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {recap.periodLabel}
            </p>
          </div>
          <CalendarDays className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
        </div>

        <div className="glass-panel rounded-xl p-4 flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Rata-rata Kehadiran</p>
            <p
              className={`font-display text-2xl font-bold tabular-nums mt-1 ${
                recap.totals.avgPct !== null && recap.totals.avgPct < lowThreshold
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {recap.totals.avgPct !== null ? `${recap.totals.avgPct}%` : '—'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {recap.totals.h} catatan hadir
            </p>
          </div>
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        </div>

        <div className="glass-panel rounded-xl p-4 flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Sakit &amp; Izin</p>
            <p className="font-display text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1">
              {recap.totals.s + recap.totals.i}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Sakit: {recap.totals.s} · Izin: {recap.totals.i}
            </p>
          </div>
          <Users className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        </div>

        <div className="glass-panel rounded-xl p-4 flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Alpa</p>
            <p
              className={`font-display text-2xl font-bold tabular-nums mt-1 ${
                recap.totals.a > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-navy-900 dark:text-slate-100'
              }`}
            >
              {recap.totals.a}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {students.length} siswa aktif
            </p>
          </div>
          <XCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
        </div>
      </div>

      {/* Semester 6-Month Summary Strip */}
      {mode === 'semester' && (
        <div className="no-print space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 px-0.5">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CalendarRange className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              Ringkasan 6 Bulan — Klik bulan untuk melihat rincian pertemuan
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
                <p className="text-xs font-semibold text-navy-800 dark:text-slate-100">
                  {ms.fullLabel}
                </p>
                <p
                  className={`font-display text-lg font-bold tabular-nums mt-1 ${
                    ms.pct === null
                      ? 'text-slate-400 dark:text-slate-500'
                      : ms.pct < lowThreshold
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {ms.pct !== null ? `${ms.pct}%` : '—'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                  {ms.sessionCount} sesi · A: {ms.a}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Recap Table */}
      <div className="glass-panel rounded-xl overflow-hidden print:border-0 print:rounded-none">
        <div className="no-print px-5 py-3.5 border-b border-slate-300/45 dark:border-slate-700/45 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
              Rekapitulasi Kehadiran — {className}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {recap.periodLabel} · {recap.totals.sessionCount} sesi tercatat
            </p>
          </div>
          {showMatrixCols && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              H = Hadir · S = Sakit · I = Izin · A = Alpa
            </span>
          )}
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Memuat data absensi...
          </div>
        ) : students.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <CalendarDays className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Belum ada data siswa di kelas {className}.
            </p>
          </div>
        ) : (
          <>
            {recap.totals.sessionCount === 0 && (
              <div className="px-5 py-2.5 glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-xs text-amber-800 dark:text-amber-300">
                Belum ada sesi absensi tercatat pada periode <strong>{recap.periodLabel}</strong>.
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-xs font-medium text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-3 text-center w-12">No</th>
                    <th className="py-3 px-4 min-w-[180px]">Nama Siswa</th>

                    {mode === 'semester' &&
                      recap.semesterMonths.map((m) => (
                        <th key={m.monthKey} className="py-3 px-2.5 text-center whitespace-nowrap">
                          {m.shortLabel}
                        </th>
                      ))}

                    {showMatrixCols &&
                      recap.meetingColumns.map((col) => (
                        <th
                          key={col.sessionId}
                          title={col.topicSummary || `${col.shortLabel} (${col.date})`}
                          className="py-2.5 px-2 text-center whitespace-nowrap"
                        >
                          <div className="font-semibold">{col.shortLabel}</div>
                          <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                            {col.dateLabel}
                          </div>
                        </th>
                      ))}

                    <th className="py-3 px-3 text-right">H</th>
                    <th className="py-3 px-3 text-right">S</th>
                    <th className="py-3 px-3 text-right">I</th>
                    <th className="py-3 px-3 text-right">A</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Kehadiran</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                  {recap.rows.map((row) => (
                    <tr
                      key={row.student.uid}
                      className="hover:bg-white/45 dark:hover:bg-slate-800/35"
                    >
                      <td className="py-2.5 px-3 text-center tabular-nums text-slate-500 dark:text-slate-400">
                        {row.student.absenNumber}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-navy-900 dark:text-slate-100 whitespace-nowrap">
                        {row.student.displayName}
                      </td>

                      {mode === 'semester' &&
                        recap.semesterMonths.map((m) => {
                          const mb = row.byMonth[m.monthKey];
                          return (
                            <td
                              key={m.monthKey}
                              className={`py-2.5 px-2.5 text-center tabular-nums text-xs ${
                                mb && mb.pct !== null
                                  ? mb.pct < lowThreshold
                                    ? 'text-red-700 dark:text-red-400 font-semibold'
                                    : 'text-navy-700 dark:text-slate-200'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              {mb && mb.pct !== null ? `${mb.pct}%` : '—'}
                            </td>
                          );
                        })}

                      {showMatrixCols &&
                        recap.meetingColumns.map((col) => {
                          const st = row.bySession[col.sessionId];
                          return (
                            <td
                              key={col.sessionId}
                              className={`py-2.5 px-2 text-center text-xs tabular-nums ${matrixStatusClass(st)}`}
                            >
                              {statusCode(st)}
                            </td>
                          );
                        })}

                      <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
                        {row.h}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                        {row.s}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                        {row.i}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-red-700 dark:text-red-400 font-medium">
                        {row.a}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-semibold">
                        <span
                          className={
                            row.pct === null
                              ? 'text-slate-400 dark:text-slate-500 font-normal'
                              : row.pct < lowThreshold
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-navy-900 dark:text-slate-100'
                          }
                        >
                          {row.pct !== null ? `${row.pct}%` : '—'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>

                <tfoot>
                  <tr className="glass-subtle border-t border-slate-300/60 dark:border-slate-700/60 text-xs font-semibold text-navy-900 dark:text-slate-100">
                    <td className="py-3 px-3" />
                    <td className="py-3 px-4 whitespace-nowrap">TOTAL / RATA-RATA</td>

                    {mode === 'semester' &&
                      recap.monthlySummary.map((ms) => (
                        <td
                          key={ms.monthKey}
                          className={`py-3 px-2.5 text-center tabular-nums ${
                            ms.pct === null
                              ? 'text-slate-400 dark:text-slate-500 font-normal'
                              : ms.pct < lowThreshold
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-navy-800 dark:text-slate-200'
                          }`}
                        >
                          {ms.pct !== null ? `${ms.pct}%` : '—'}
                        </td>
                      ))}

                    {showMatrixCols &&
                      recap.meetingColumns.map((col) => (
                        <td key={col.sessionId} className="py-3 px-2 text-center text-slate-400">
                          —
                        </td>
                      ))}

                    <td className="py-3 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                      {recap.totals.h}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-navy-700 dark:text-slate-200">
                      {recap.totals.s}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-navy-700 dark:text-slate-200">
                      {recap.totals.i}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-red-700 dark:text-red-400">
                      {recap.totals.a}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      {recap.totals.avgPct !== null ? `${recap.totals.avgPct}%` : '—'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Print-only Teacher Signature */}
      <PrintSignatureBlock
        teacherName={mathTeacher.name}
        teacherNip={mathTeacher.nip}
        leftNote={
          mode !== 'all'
            ? 'Keterangan: H = Hadir · S = Sakit · I = Izin · A = Alpa'
            : undefined
        }
      />
    </div>
  );
}
