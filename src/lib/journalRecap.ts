import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { LearningJournal, SemesterType } from '../types/lms';
import {
  formatMonthKeyFull,
  getSemesterMonthDefs,
  type MonthDef,
} from './attendanceRecap';

export type JournalRecapMode = 'monthly' | 'semester' | 'all';

export interface JournalMonthSummaryItem extends MonthDef {
  entryCount: number;
  totalJp: number;
  classCount: number;
}

export interface JournalClassSummaryItem {
  classId: string;
  className: string;
  entryCount: number;
  totalJp: number;
  methods: string[];
}

export interface ComputedJournalRecap {
  mode: JournalRecapMode;
  periodLabel: string;
  periodFileSlug: string;
  semesterMonths: MonthDef[];
  monthlySummary: JournalMonthSummaryItem[];
  classSummary: JournalClassSummaryItem[];
  filteredJournals: LearningJournal[];
  totals: {
    entryCount: number;
    totalJp: number;
    uniqueClasses: number;
    uniqueMethods: number;
    withNotesCount: number;
    withAttachmentsCount: number;
  };
}

/**
 * Parses common lesson hour strings into an estimated number of JP (Jam Pelajaran).
 * Examples:
 * - "1 - 2", "1–2", "1 s.d 2" -> 2
 * - "3 - 5" -> 3
 * - "1, 2, 3" -> 3
 * - "2 JP" -> 2
 */
export function parseLessonHoursCount(raw: string | undefined): number {
  const s = (raw || '').trim().toLowerCase();
  if (!s) return 0;

  // Match range like "1 - 2", "1–2", "1-3", "1 s.d. 2", "1 sampai 2"
  const rangeMatch = s.match(/(\d{1,2})\s*(?:-|–|—|s\.?d\.?|sampai|ke)\s*(\d{1,2})/);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    if (end >= start && start >= 0 && end - start + 1 <= 16) {
      return end - start + 1;
    }
  }

  // Match comma-separated numbers like "1, 2, 3"
  if (s.includes(',')) {
    const nums = s
      .split(',')
      .map((part) => Number((part.match(/\d{1,2}/) || [])[0]))
      .filter((n) => Number.isFinite(n) && n > 0 && n <= 20);
    if (nums.length > 0) {
      return new Set(nums).size;
    }
  }

  // Match "2 jp" / "2 jam"
  const jpMatch = s.match(/(\d{1,2})\s*(?:jp|jam)/);
  if (jpMatch) {
    const n = Number(jpMatch[1]);
    if (n > 0 && n <= 16) return n;
  }

  // Single lesson hour number means 1 JP slot
  if (/^\d{1,2}$/.test(s)) return 1;

  // Fallback for any non-empty descriptive string
  return 1;
}

export function getAvailableJournalAcademicYears(
  activeAcademicYear: string,
  journals: LearningJournal[]
): string[] {
  const years = new Set<string>();
  if (activeAcademicYear) years.add(activeAcademicYear);

  journals.forEach((j) => {
    const m = (j.date || '').match(/^(\d{4})-(\d{2})/);
    if (!m) return;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const ay = mo >= 7 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
    years.add(ay);
  });

  return Array.from(years).sort((a, b) => b.localeCompare(a));
}

export function getAvailableJournalMonthOptions(
  journals: LearningJournal[],
  activeSemester: SemesterType,
  activeAcademicYear: string
): { monthKey: string; label: string; entryCount: number }[] {
  const counts = new Map<string, number>();
  journals.forEach((j) => {
    const ym = (j.date || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym)) {
      counts.set(ym, (counts.get(ym) || 0) + 1);
    }
  });

  const semMonths = getSemesterMonthDefs(activeSemester, activeAcademicYear);
  semMonths.forEach((m) => {
    if (!counts.has(m.monthKey)) counts.set(m.monthKey, 0);
  });

  const nowKey = new Date().toISOString().slice(0, 7);
  if (!counts.has(nowKey)) counts.set(nowKey, 0);

  return Array.from(counts.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([monthKey, entryCount]) => ({
      monthKey,
      label: formatMonthKeyFull(monthKey),
      entryCount,
    }));
}

export function computeJournalPeriodRecap(
  journals: LearningJournal[],
  options: {
    mode: JournalRecapMode;
    selectedMonth: string; // YYYY-MM
    selectedSemester: SemesterType;
    selectedAcademicYear: string;
  }
): ComputedJournalRecap {
  const { mode, selectedMonth, selectedSemester, selectedAcademicYear } = options;
  const semesterMonths = getSemesterMonthDefs(selectedSemester, selectedAcademicYear);
  const semesterKeySet = new Set(semesterMonths.map((m) => m.monthKey));

  const inPeriod = (dateStr: string) => {
    const ym = (dateStr || '').slice(0, 7);
    if (mode === 'monthly') return ym === selectedMonth;
    if (mode === 'semester') return semesterKeySet.has(ym);
    return true;
  };

  const filteredJournals = journals
    .filter((j) => inPeriod(j.date))
    .sort((a, b) => b.date.localeCompare(a.date) || a.className.localeCompare(b.className));

  // Monthly summary across the 6 months of selected semester
  const monthBuckets = new Map<
    string,
    { entryCount: number; totalJp: number; classIds: Set<string> }
  >();
  semesterMonths.forEach((m) => {
    monthBuckets.set(m.monthKey, { entryCount: 0, totalJp: 0, classIds: new Set() });
  });

  journals.forEach((j) => {
    const ym = (j.date || '').slice(0, 7);
    const b = monthBuckets.get(ym);
    if (!b) return;
    b.entryCount += 1;
    b.totalJp += parseLessonHoursCount(j.lessonHours);
    b.classIds.add(j.classId);
  });

  const monthlySummary: JournalMonthSummaryItem[] = semesterMonths.map((m) => {
    const b = monthBuckets.get(m.monthKey)!;
    return {
      ...m,
      entryCount: b.entryCount,
      totalJp: b.totalJp,
      classCount: b.classIds.size,
    };
  });

  // Class breakdown for filtered period
  const classBuckets = new Map<
    string,
    { className: string; entryCount: number; totalJp: number; methodSet: Set<string> }
  >();
  const uniqueMethodsSet = new Set<string>();
  let totalJp = 0;
  let withNotesCount = 0;
  let withAttachmentsCount = 0;

  filteredJournals.forEach((j) => {
    const jp = parseLessonHoursCount(j.lessonHours);
    totalJp += jp;

    const method = (j.learningMethod || '').trim();
    if (method) uniqueMethodsSet.add(method);
    if ((j.classNotes || '').trim()) withNotesCount += 1;
    if (j.attachments && j.attachments.length > 0) withAttachmentsCount += 1;

    const existing = classBuckets.get(j.classId);
    if (existing) {
      existing.entryCount += 1;
      existing.totalJp += jp;
      if (method) existing.methodSet.add(method);
    } else {
      classBuckets.set(j.classId, {
        className: j.className,
        entryCount: 1,
        totalJp: jp,
        methodSet: new Set(method ? [method] : []),
      });
    }
  });

  const classSummary: JournalClassSummaryItem[] = Array.from(classBuckets.entries())
    .map(([classId, v]) => ({
      classId,
      className: v.className,
      entryCount: v.entryCount,
      totalJp: v.totalJp,
      methods: Array.from(v.methodSet),
    }))
    .sort((a, b) => a.className.localeCompare(b.className));

  const periodLabel =
    mode === 'monthly'
      ? `Bulan ${formatMonthKeyFull(selectedMonth)}`
      : mode === 'semester'
      ? `Semester ${selectedSemester} · TA ${selectedAcademicYear}`
      : 'Semua Periode';

  const safeYear = selectedAcademicYear.replace(/\//g, '-');
  const periodFileSlug =
    mode === 'monthly'
      ? `Bulan_${selectedMonth}`
      : mode === 'semester'
      ? `Semester_${selectedSemester}_${safeYear}`
      : 'Semua_Periode';

  return {
    mode,
    periodLabel,
    periodFileSlug,
    semesterMonths,
    monthlySummary,
    classSummary,
    filteredJournals,
    totals: {
      entryCount: filteredJournals.length,
      totalJp,
      uniqueClasses: classSummary.length,
      uniqueMethods: uniqueMethodsSet.size,
      withNotesCount,
      withAttachmentsCount,
    },
  };
}

function getChronologicalJournals(recap: ComputedJournalRecap): LearningJournal[] {
  return [...recap.filteredJournals].sort(
    (a, b) => a.date.localeCompare(b.date) || a.className.localeCompare(b.className)
  );
}

function autoFitColumns(ws: XLSX.WorkSheet, rows: (string | number)[][]): void {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, idx) => {
      const len = String(cell ?? '').length;
      const w = Math.min(48, Math.max(6, len + 2));
      if (!widths[idx] || w > widths[idx]) widths[idx] = w;
    });
  }
  ws['!cols'] = widths.map((wch) => ({ wch }));
}

function sanitizeFileSegment(raw: string): string {
  return raw.replace(/\s+/g, '_').replace(/[\\/?*[\]:]/g, '').trim() || 'Jurnal';
}

export function exportJournalRecapCSV(scopeLabel: string, recap: ComputedJournalRecap): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const ordered = getChronologicalJournals(recap);
  const headers = [
    'No',
    'Tanggal',
    'Kelas',
    'Jam Pelajaran',
    'Estimasi JP',
    'Topik / Materi',
    'Metode Pembelajaran',
    'Ringkasan Materi',
    'Catatan Kelas',
    'Lampiran',
  ];

  const dataRows = ordered.map((j, idx) => [
    idx + 1,
    j.date,
    j.className,
    j.lessonHours,
    parseLessonHoursCount(j.lessonHours),
    j.topic,
    j.learningMethod,
    j.materialSummary || '',
    j.classNotes || '',
    (j.attachments || []).map((a) => `${a.title} (${a.url})`).join('; '),
  ]);

  const lines = [
    [`Rekap Jurnal Pembelajaran Kelas - ${scopeLabel} - ${recap.periodLabel}`]
      .map(escapeCell)
      .join(','),
    headers.map(escapeCell).join(','),
    ...dataRows.map((row) => row.map(escapeCell).join(',')),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Rekap_Jurnal_${sanitizeFileSegment(scopeLabel)}_${recap.periodFileSlug}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportJournalRecapExcel(scopeLabel: string, recap: ComputedJournalRecap): void {
  const wb = XLSX.utils.book_new();
  const ordered = getChronologicalJournals(recap);

  const mainRows: (string | number)[][] = [
    [`REKAP JURNAL PEMBELAJARAN KELAS — ${scopeLabel.toUpperCase()}`],
    [
      `Periode: ${recap.periodLabel}`,
      `Total Jurnal: ${recap.totals.entryCount}`,
      `Total Estimasi JP: ${recap.totals.totalJp}`,
    ],
    [],
    [
      'No',
      'Tanggal',
      'Kelas',
      'Jam Pelajaran',
      'Estimasi JP',
      'Topik / Materi',
      'Metode Pembelajaran',
      'Ringkasan Materi',
      'Catatan Kelas',
      'Lampiran',
    ],
    ...ordered.map((j, idx) => [
      idx + 1,
      j.date,
      j.className,
      j.lessonHours,
      parseLessonHoursCount(j.lessonHours),
      j.topic,
      j.learningMethod,
      j.materialSummary || '',
      j.classNotes || '',
      (j.attachments || []).map((a) => `${a.title} (${a.url})`).join('; '),
    ]),
    [
      '',
      'TOTAL',
      `${recap.totals.uniqueClasses} kelas`,
      '',
      recap.totals.totalJp,
      `${recap.totals.entryCount} entri jurnal`,
      `${recap.totals.uniqueMethods} metode`,
      '',
      `${recap.totals.withNotesCount} catatan`,
      `${recap.totals.withAttachmentsCount} berlampiran`,
    ],
  ];

  const wsMain = XLSX.utils.aoa_to_sheet(mainRows);
  autoFitColumns(wsMain, mainRows);
  XLSX.utils.book_append_sheet(wb, wsMain, 'Rekap_Jurnal');

  if (recap.mode === 'semester') {
    const monthlyRows: (string | number)[][] = [
      [`RINGKASAN JURNAL BULANAN — ${recap.periodLabel}`],
      [],
      ['Bulan', 'Jumlah Jurnal', 'Estimasi JP', 'Jumlah Kelas Tercatat'],
      ...recap.monthlySummary.map((ms) => [ms.fullLabel, ms.entryCount, ms.totalJp, ms.classCount]),
      [
        'TOTAL SEMESTER',
        recap.monthlySummary.reduce((acc, m) => acc + m.entryCount, 0),
        recap.monthlySummary.reduce((acc, m) => acc + m.totalJp, 0),
        recap.totals.uniqueClasses,
      ],
    ];
    const wsMonthly = XLSX.utils.aoa_to_sheet(monthlyRows);
    autoFitColumns(wsMonthly, monthlyRows);
    XLSX.utils.book_append_sheet(wb, wsMonthly, 'Ringkasan_Bulanan');
  }

  if (recap.classSummary.length > 0) {
    const classRows: (string | number)[][] = [
      [`RINGKASAN JURNAL PER KELAS — ${recap.periodLabel}`],
      [],
      ['Kelas', 'Jumlah Jurnal', 'Estimasi JP', 'Metode Pembelajaran'],
      ...recap.classSummary.map((cs) => [
        cs.className,
        cs.entryCount,
        cs.totalJp,
        cs.methods.join(', '),
      ]),
    ];
    const wsClass = XLSX.utils.aoa_to_sheet(classRows);
    autoFitColumns(wsClass, classRows);
    XLSX.utils.book_append_sheet(wb, wsClass, 'Ringkasan_Kelas');
  }

  XLSX.writeFile(wb, `Rekap_Jurnal_${sanitizeFileSegment(scopeLabel)}_${recap.periodFileSlug}.xlsx`);
}

export function exportJournalRecapPDF(
  scopeLabel: string,
  recap: ComputedJournalRecap,
  appName: string
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const year = new Date().getFullYear();

  // Header
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Rekapitulasi Jurnal Pembelajaran Kelas — ${scopeLabel}`, 14, 15);

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Periode: ${recap.periodLabel}  ·  ${recap.totals.entryCount} jurnal  ·  ${recap.totals.totalJp} estimasi JP  ·  ${recap.totals.uniqueClasses} kelas`,
    14,
    21
  );

  const ordered = getChronologicalJournals(recap);
  const headRow = ['No', 'Tanggal', 'Kelas', 'Jam', 'JP', 'Topik / Materi', 'Metode', 'Catatan Kelas'];
  const bodyRows: (string | number)[][] = ordered.map((j, idx) => [
    idx + 1,
    j.date,
    j.className,
    j.lessonHours,
    parseLessonHoursCount(j.lessonHours),
    j.topic,
    j.learningMethod,
    (j.classNotes || '').trim() || '—',
  ]);

  bodyRows.push([
    '',
    'TOTAL',
    `${recap.totals.uniqueClasses} kelas`,
    '',
    recap.totals.totalJp,
    `${recap.totals.entryCount} jurnal pembelajaran`,
    `${recap.totals.uniqueMethods} metode`,
    `${recap.totals.withNotesCount} bercatatan`,
  ]);

  autoTable(doc, {
    startY: 26,
    head: [headRow],
    body: bodyRows,
    theme: 'grid',
    styles: {
      fontSize: 8.2,
      cellPadding: 2.2,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'top',
    },
    headStyles: {
      fillColor: [30, 64, 175],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { halign: 'center', cellWidth: 23 },
      2: { halign: 'center', cellWidth: 22 },
      3: { halign: 'center', cellWidth: 16 },
      4: { halign: 'center', cellWidth: 11 },
      5: { halign: 'left', cellWidth: 82 },
      6: { halign: 'left', cellWidth: 38 },
      7: { halign: 'left' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === bodyRows.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [241, 245, 249];
      }
    },
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`© ${year} ${appName} • SMA Negeri 2 Pujut`, 14, pageHeight - 7);
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - 14, pageHeight - 7, { align: 'right' });
  }

  doc.save(`Rekap_Jurnal_${sanitizeFileSegment(scopeLabel)}_${recap.periodFileSlug}.pdf`);
}
