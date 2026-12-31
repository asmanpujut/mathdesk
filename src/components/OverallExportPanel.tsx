import { Check, FileDown, FileSpreadsheet, Loader2, Table2 } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  exportOverallRecapToExcel,
  exportOverallRecapToPdf,
  loadOverallRecapData,
  type OverallRecapDataset,
} from '../lib/overallExport';
import { resolveMathTeacherInfo } from '../lib/pdfPrintHelpers';
import type { AcademicSettings, Classroom } from '../types/lms';

interface OverallExportPanelProps {
  classes: Classroom[];
  academicSettings: AcademicSettings;
  appName: string;
}

export function OverallExportPanel({
  classes,
  academicSettings,
  appName,
}: OverallExportPanelProps) {
  const { profile } = useAuth();
  const mathTeacher = resolveMathTeacherInfo(profile, academicSettings);
  const [busyFormat, setBusyFormat] = useState<'excel' | 'pdf' | 'preview' | null>(null);
  const [previewData, setPreviewData] = useState<OverallRecapDataset | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const ensureData = async (): Promise<OverallRecapDataset> => {
    const dataset = await loadOverallRecapData(classes, academicSettings, appName, mathTeacher);
    setPreviewData(dataset);
    return dataset;
  };

  const handleExportExcel = async () => {
    if (classes.length === 0) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusyFormat('excel');
    try {
      const data = await ensureData();
      exportOverallRecapToExcel(data);
      setFeedback(
        `Excel (.xlsx) berhasil diunduh: ${data.classes.length} kelas (${data.totals.studentCount} murid) beserta ringkasan per kelas.`
      );
      setTimeout(() => setFeedback(null), 5000);
    } catch (error) {
      console.error(error);
      setErrorMsg('Gagal menyiapkan ekspor Excel. Pastikan koneksi aktif dan coba lagi.');
    } finally {
      setBusyFormat(null);
    }
  };

  const handleExportPdf = async () => {
    if (classes.length === 0) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusyFormat('pdf');
    try {
      const data = await ensureData();
      exportOverallRecapToPdf(data);
      setFeedback(
        `PDF berhasil diunduh: ${data.classes.length} kelas (${data.totals.studentCount} murid) lengkap dengan ringkasan per kelas.`
      );
      setTimeout(() => setFeedback(null), 5000);
    } catch (error) {
      console.error(error);
      setErrorMsg('Gagal menyiapkan ekspor PDF. Pastikan koneksi aktif dan coba lagi.');
    } finally {
      setBusyFormat(null);
    }
  };

  const handleTogglePreview = async () => {
    if (showPreview) {
      setShowPreview(false);
      return;
    }
    if (classes.length === 0) return;
    setErrorMsg(null);
    setBusyFormat('preview');
    try {
      await ensureData();
      setShowPreview(true);
    } catch (error) {
      console.error(error);
      setErrorMsg('Gagal memuat ringkasan per kelas.');
    } finally {
      setBusyFormat(null);
    }
  };

  return (
    <section className="no-print glass-panel rounded-xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
            Ekspor Rekapitulasi Keseluruhan (Nilai &amp; Absensi)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Unduh rekap seluruh kelas ({classes.length} kelas) sesuai{' '}
            <strong className="text-navy-800 dark:text-slate-200">
              PPA Edisi Revisi 2025
            </strong>{' '}
            — lengkap dengan ringkasan per kelas, sheet/halaman tiap kelas, capaian KKTP, umpan balik, serta kehadiran (H/S/I/A).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={classes.length === 0 || busyFormat !== null}
            onClick={handleTogglePreview}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium glass-input border text-navy-700 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-slate-800/60 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {busyFormat === 'preview' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Table2 className="w-3.5 h-3.5" />
            )}
            <span>{showPreview ? 'Tutup Ringkasan' : 'Lihat Ringkasan'}</span>
          </button>

          <button
            type="button"
            disabled={classes.length === 0 || busyFormat !== null}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {busyFormat === 'excel' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            <span>{busyFormat === 'excel' ? 'Menyiapkan...' : 'Excel (.xlsx)'}</span>
          </button>

          <button
            type="button"
            disabled={classes.length === 0 || busyFormat !== null}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs btn-gold font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {busyFormat === 'pdf' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            <span>{busyFormat === 'pdf' ? 'Menyiapkan...' : 'Unduh PDF'}</span>
          </button>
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

      {showPreview && previewData && (
        <div className="overflow-x-auto border border-slate-300/45 dark:border-slate-700/45 rounded-lg">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-2.5 px-3">Kelas</th>
                <th className="py-2.5 px-3">Wali Kelas</th>
                <th className="py-2.5 px-3 text-center">Murid</th>
                <th className="py-2.5 px-3">Pendekatan KKTP</th>
                <th className="py-2.5 px-3 text-right">Rata² Sumatif</th>
                <th className="py-2.5 px-3 text-right">Tuntas KKTP</th>
                <th className="py-2.5 px-3 text-center">Sesi</th>
                <th className="py-2.5 px-3 text-center">H / S / I / A</th>
                <th className="py-2.5 px-3 text-right">% Hadir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300/40 dark:divide-slate-700/40">
              {previewData.classes.map((cls) => (
                <tr key={cls.classId} className="hover:bg-white/40 dark:hover:bg-slate-800/35">
                  <td className="py-2 px-3 font-semibold text-navy-900 dark:text-slate-100">
                    {cls.className}
                  </td>
                  <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                    {cls.waliKelasName}
                  </td>
                  <td className="py-2 px-3 text-center tabular-nums">{cls.studentCount}</td>
                  <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                    {cls.kktpApproachLabel} ({cls.kktpThreshold})
                  </td>
                  <td className="py-2 px-3 text-right font-semibold tabular-nums">
                    {cls.avgScore}
                  </td>
                  <td className="py-2 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                    {cls.achievedCount}/{cls.studentCount} ({cls.achievedPct}%)
                  </td>
                  <td className="py-2 px-3 text-center tabular-nums">{cls.sessionCount}</td>
                  <td className="py-2 px-3 text-center tabular-nums text-slate-600 dark:text-slate-300">
                    {cls.totalHadir}/{cls.totalSakit}/{cls.totalIzin}/{cls.totalAlpa}
                  </td>
                  <td className="py-2 px-3 text-right font-semibold tabular-nums">
                    {cls.attendancePct}%
                  </td>
                </tr>
              ))}
              <tr className="glass-subtle font-semibold text-navy-900 dark:text-slate-100 border-t border-slate-300/60 dark:border-slate-700/60">
                <td className="py-2.5 px-3" colSpan={2}>
                  TOTAL / RATA-RATA KESELURUHAN
                </td>
                <td className="py-2.5 px-3 text-center tabular-nums">
                  {previewData.totals.studentCount}
                </td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3 text-right tabular-nums">
                  {previewData.totals.avgScore}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                  {previewData.totals.achievedCount}/{previewData.totals.studentCount} (
                  {previewData.totals.achievedPct}%)
                </td>
                <td className="py-2.5 px-3 text-center tabular-nums">
                  {previewData.totals.sessionCount}
                </td>
                <td className="py-2.5 px-3 text-center tabular-nums">
                  {previewData.totals.totalHadir}/{previewData.totals.totalSakit}/
                  {previewData.totals.totalIzin}/{previewData.totals.totalAlpa}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums">
                  {previewData.totals.attendancePct}%
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
