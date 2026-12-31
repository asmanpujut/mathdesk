import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Ppa2025ReferencePanel } from '../../components/Ppa2025ReferencePanel';
import { PrintHeaderBlock, PrintSignatureBlock } from '../../components/PrintReportChrome';
import { useAuth } from '../../contexts/AuthContext';
import { exportRowsToCSV, exportRowsToExcel, printReport } from '../../lib/export';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { exportClassGradeRecapPDF } from '../../lib/gradeRecapPdf';
import { resolveMathTeacherInfo } from '../../lib/pdfPrintHelpers';
import { normalizeStudentsByName } from '../../lib/studentOrder';
import {
  evaluateKktpResult,
  generateCompetencyDescription,
  getKktpTiers,
  KKTP_APPROACH_META,
  normalizeAveragesForDisplay,
  PPA_2025_DEFAULT_INTERVAL_RANGES,
  sanitizeIntervalRanges,
} from '../../lib/grading';
import type {
  AcademicSettings,
  Classroom,
  ClassStudent,
  FinalGrade,
  GradeConfig,
  KktpApproach,
  KktpIntervalRanges,
} from '../../types/lms';

interface HomeroomGradesPageProps {
  classes: Classroom[];
  academicSettings?: AcademicSettings;
  appName?: string;
}

const DEFAULT_ACADEMIC: AcademicSettings = {
  activeSemester: 'Ganjil',
  academicYear: '2026/2027',
};

export function HomeroomGradesPage({
  classes,
  academicSettings = DEFAULT_ACADEMIC,
  appName = 'MathDesk',
}: HomeroomGradesPageProps) {
  const { effectiveClassId, profile } = useAuth();
  const mathTeacher = resolveMathTeacherInfo(profile, academicSettings);
  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [finalGrades, setFinalGrades] = useState<FinalGrade[]>([]);
  const [kktpApproach, setKktpApproach] = useState<KktpApproach>('interval');
  const [intervalRanges, setIntervalRanges] = useState<KktpIntervalRanges>({
    ...PPA_2025_DEFAULT_INTERVAL_RANGES,
  });
  const [criteria, setCriteria] = useState<string[]>([]);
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
        const [stSnap, fgSnap, cfgSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'classes', effectiveClassId, 'students'),
              orderBy('absenNumber', 'asc'),
              limit(100)
            )
          ),
          getDocs(
            query(collection(db, 'final_grades'), where('classId', '==', effectiveClassId), limit(100))
          ),
          getDoc(doc(db, 'grade_configs', effectiveClassId)),
        ]);
        if (!auth.currentUser) return;

        setStudents(normalizeStudentsByName(stSnap.docs.map((d) => d.data() as ClassStudent)));
        setFinalGrades(
          fgSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FinalGrade, 'id'>) }))
        );

        if (cfgSnap.exists()) {
          const cfg = cfgSnap.data() as GradeConfig;
          setKktpApproach(cfg.kktpApproach || 'interval');
          setIntervalRanges(sanitizeIntervalRanges(cfg.intervalRanges, cfg.kkm));
          setCriteria(cfg.kktpCriteria || []);
        } else {
          setKktpApproach('interval');
          setIntervalRanges({ ...PPA_2025_DEFAULT_INTERVAL_RANGES });
          setCriteria([]);
        }
      } catch (error) {
        if (!auth.currentUser) return;
        handleFirestoreError(error, OperationType.LIST, 'final_grades');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [effectiveClassId]);

  const safeRanges = sanitizeIntervalRanges(intervalRanges);
  const kkm = safeRanges.tier2Max + 1;
  const finalMap = new Map(finalGrades.map((fg) => [fg.studentUid, fg]));
  const tiers = getKktpTiers(kktpApproach, kkm, safeRanges);
  const approachLabel = KKTP_APPROACH_META[kktpApproach].label;

  const tierCounts: Record<string, number> = {};
  tiers.forEach((t) => {
    tierCounts[t.id] = 0;
  });
  students.forEach((st) => {
    const tier = evaluateKktpResult(
      finalMap.get(st.uid)?.finalScore ?? 0,
      kktpApproach,
      kkm,
      safeRanges
    );
    tierCounts[tier.id] = (tierCounts[tier.id] || 0) + 1;
  });
  const maxBar = Math.max(1, ...Object.values(tierCounts));

  const exportHeaders = [
    'No',
    'Nama Murid',
    'Asesmen Awal',
    'Asesmen Formatif',
    'Sumatif Lingkup Materi',
    'Sumatif Akhir Semester',
    'Skor Akhir (Bobot Sumatif)',
    'Pendekatan KKTP',
    'Capaian KKTP',
    'Status Ketuntasan',
    'Tahap Belajar',
    'Rekomendasi Tindak Lanjut',
    'Umpan Balik / Tindak Lanjut Guru',
    'Deskripsi Capaian (PPA 2025)',
  ];

  const buildRows = () =>
    students.map((st) => {
      const fg = finalMap.get(st.uid);
      const norm = normalizeAveragesForDisplay(fg?.averages);
      const val = fg?.finalScore ?? 0;
      const tier = evaluateKktpResult(val, kktpApproach, kkm, safeRanges);
      const desc = generateCompetencyDescription(
        fg?.averages,
        val,
        kkm,
        kktpApproach,
        safeRanges
      );
      return [
        st.absenNumber,
        st.displayName,
        norm.awal,
        norm.formatif,
        norm.pts,
        norm.pas,
        val,
        approachLabel,
        kktpApproach === 'interval' ? `${tier.label} (${tier.rangeLabel})` : tier.label,
        tier.statusLabel,
        tier.learningStage,
        tier.followUp,
        fg?.teacherFeedback || '',
        desc,
      ];
    });

  const handleExportCSV = () => {
    exportRowsToCSV(`Laporan_Nilai_PPA2025_${className}`, exportHeaders, buildRows());
  };

  const handleExportExcel = () => {
    exportRowsToExcel(`Laporan_Nilai_PPA2025_${className}`, className, exportHeaders, buildRows());
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100">
            Rekap &amp; Grafik Nilai — {className}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Pendekatan KKTP: <strong className="text-navy-800 dark:text-slate-200">{approachLabel}</strong> · PPA Edisi Revisi 2025 (read-only).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-navy-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-navy-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            disabled={students.length === 0}
            onClick={() =>
              exportClassGradeRecapPDF({
                className,
                students,
                finalGrades,
                kktpApproach,
                kkm,
                intervalRanges: safeRanges,
                semester: academicSettings.activeSemester,
                academicYear: academicSettings.academicYear,
                appName,
                teacherName: mathTeacher.name,
                teacherNip: mathTeacher.nip,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-btn-dark rounded-lg disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Unduh PDF</span>
          </button>
          <button
            type="button"
            disabled={students.length === 0}
            onClick={printReport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-navy-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak</span>
          </button>
        </div>
      </div>

      <PrintHeaderBlock
        title="Rekapitulasi Nilai Siswa"
        subtitle={`Mata Pelajaran: Matematika · Kelas ${className} · Semester ${academicSettings.activeSemester} · TA ${academicSettings.academicYear}`}
        metaLine={`Pendekatan KKTP: ${approachLabel} (Ambang ${kkm}) · Jumlah Siswa: ${students.length}`}
      />

      {/* Grafik Distribusi KKTP */}
      <div className="no-print glass-panel rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-navy-900 dark:text-slate-100">
            Distribusi Ketercapaian Tujuan Pembelajaran ({approachLabel})
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Ambang Ketuntasan: {kkm}
          </span>
        </div>

        <div
          className={`grid gap-4 items-end h-36 pt-4 ${
            tiers.length === 2 ? 'grid-cols-2 max-w-md mx-auto' : 'grid-cols-2 sm:grid-cols-4'
          }`}
        >
          {tiers.map((item) => {
            const count = tierCounts[item.id] || 0;
            const heightPct = Math.round((count / maxBar) * 100);
            return (
              <div key={item.id} className="flex flex-col items-center gap-1.5 h-full justify-end">
                <span className="text-xs font-semibold text-navy-700 dark:text-slate-200 tabular-nums">
                  {count} murid
                </span>
                <div className="w-full max-w-[64px] bg-slate-200/55 dark:bg-slate-800/55 rounded-t-md h-20 flex items-end overflow-hidden">
                  <div
                    className={`w-full ${item.barClass} rounded-t-md transition-all`}
                    style={{ height: `${Math.max(count > 0 ? 12 : 0, heightPct)}%` }}
                  />
                </div>
                <div className="text-center">
                  <span className="block text-[11px] font-semibold text-navy-700 dark:text-slate-200">
                    {item.label}
                  </span>
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {kktpApproach === 'deskripsi'
                      ? item.rangeLabel
                      : `${item.rangeLabel} · ${item.learningStage}`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Ppa2025ReferencePanel
        threshold={kkm}
        approach={kktpApproach}
        intervalRanges={safeRanges}
        criteria={criteria}
      />

      <div className="glass-panel rounded-xl overflow-hidden print:border-0 print:rounded-none">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Memuat data nilai...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">No</th>
                  <th className="py-3 px-4 min-w-[160px]">Nama Murid</th>
                  <th className="py-3 px-2.5 text-right">Awal</th>
                  <th className="py-3 px-2.5 text-right">Formatif</th>
                  <th className="py-3 px-2.5 text-right">Sum. LM</th>
                  <th className="py-3 px-2.5 text-right">Sum. AS</th>
                  <th className="py-3 px-3 text-right">Akhir</th>
                  <th className="py-3 px-4 min-w-[140px]">Capaian KKTP</th>
                  <th className="py-3 px-4 min-w-[260px]">Umpan Balik / Deskripsi (PPA 2025)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                {students.map((st) => {
                  const fg = finalMap.get(st.uid);
                  const norm = normalizeAveragesForDisplay(fg?.averages);
                  const val = fg?.finalScore ?? 0;
                  const tier = evaluateKktpResult(val, kktpApproach, kkm, safeRanges);
                  const desc = generateCompetencyDescription(
                    fg?.averages,
                    val,
                    kkm,
                    kktpApproach,
                    safeRanges
                  );
                  return (
                    <tr
                      key={st.uid}
                      className="hover:bg-white/45 dark:hover:bg-slate-800/40 align-top"
                    >
                      <td className="py-3 px-4 tabular-nums text-slate-500 dark:text-slate-400">
                        {st.absenNumber}
                      </td>
                      <td className="py-3 px-4 font-medium text-navy-900 dark:text-slate-100">
                        {st.displayName}
                      </td>
                      <td className="py-3 px-2.5 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {norm.awal || '—'}
                      </td>
                      <td className="py-3 px-2.5 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {norm.formatif || '—'}
                      </td>
                      <td className="py-3 px-2.5 text-right tabular-nums text-navy-700 dark:text-slate-200">
                        {norm.pts}
                      </td>
                      <td className="py-3 px-2.5 text-right tabular-nums text-navy-700 dark:text-slate-200">
                        {norm.pas}
                      </td>
                      <td
                        className={`py-3 px-3 text-right tabular-nums font-bold ${
                          tier.isAchieved ? 'text-navy-900 dark:text-slate-100' : tier.textClass
                        }`}
                      >
                        {val}
                      </td>
                      <td className="py-3 px-4 space-y-0.5">
                        <p className={`text-xs font-semibold ${tier.textClass}`}>{tier.label}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {kktpApproach === 'deskripsi'
                            ? `Ambang ${kkm}`
                            : `${tier.learningStage} · ${tier.rangeLabel}`}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed space-y-1">
                        <p>{desc}</p>
                        {fg?.teacherFeedback && (
                          <p className="px-2 py-1 rounded bg-amber-500/10 dark:bg-amber-400/12 text-amber-950 dark:text-amber-200">
                            <strong>Catatan Guru:</strong> {fg.teacherFeedback}
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <PrintSignatureBlock
        teacherName={mathTeacher.name}
        teacherNip={mathTeacher.nip}
        leftNote="Acuan: Panduan Pembelajaran dan Asesmen (PPA) Edisi Revisi 2025 — BSKAP Kemendikdasmen RI."
      />
    </div>
  );
}
