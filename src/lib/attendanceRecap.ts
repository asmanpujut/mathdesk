import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type {
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  ClassStudent,
  SemesterType,
} from '../types/lms';
import {
  DEFAULT_MATH_TEACHER_NAME,
  DEFAULT_SCHOOL_NAME,
  drawPdfPageFooters,
  drawPdfReportHeader,
  drawPdfTeacherSignature,
  getLastAutoTableFinalY,
} from './pdfPrintHelpers';
import { normalizeStudentsByName } from './studentOrder';

export type AttendanceRecapMode = 'monthly' | 'semester' | 'all';

export const MONTH_FULL_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export interface MonthDef {
  monthKey: string; // YYYY-MM
  shortLabel: string; // e.g. Jul
  fullLabel: string; // e.g. Juli 2026
}

export interface PeriodBucketStats {
  h: number;
  s: number;
  i: number;
  a: number;
  total: number;
  pct: number | null;
}

export interface MonthlySummaryItem extends MonthDef, PeriodBucketStats {
  sessionCount: number;
}

export interface MeetingColumn {
  sessionId: string;
  date: string;
  meetingNumber: number;
  shortLabel: string; // e.g. "P1"
  dateLabel: string; // e.g. "12/08"
  topicSummary?: string;
}

export interface StudentPeriodRecapRow extends PeriodBucketStats {
  student: ClassStudent;
  byMonth: Record<string, PeriodBucketStats>;
  bySession: Record<string, AttendanceStatus | undefined>;
}

export interface ComputedAttendanceRecap {
  mode: AttendanceRecapMode;
  periodLabel: string;
  periodFileSlug: string;
  semesterMonths: MonthDef[];
  monthlySummary: MonthlySummaryItem[];
  meetingColumns: MeetingColumn[];
  rows: StudentPeriodRecapRow[];
  filteredSessions: AttendanceSession[];
  totals: {
    sessionCount: number;
    h: number;
    s: number;
    i: number;
    a: number;
    totalRecords: number;
    avgPct: number | null;
  };
}

export function formatMonthKeyFull(monthKey: string): string {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthKey;
  const year = m[1];
  const idx = Number(m[2]) - 1;
  return `${MONTH_FULL_ID[idx] || m[2]} ${year}`;
}

export function parseAcademicYears(academicYear: string): { startYear: number; endYear: number } {
  const matches = academicYear.match(/\d{4}/g);
  const fallback = new Date().getFullYear();
  const startYear = matches?.[0] ? Number(matches[0]) : fallback;
  const endYear = matches?.[1] ? Number(matches[1]) : startYear + 1;
  return { startYear, endYear };
}

export function getSemesterMonthDefs(semester: SemesterType, academicYear: string): MonthDef[] {
  const { startYear, endYear } = parseAcademicYears(academicYear);
  const monthNums = semester === 'Ganjil' ? [7, 8, 9, 10, 11, 12] : [1, 2, 3, 4, 5, 6];
  const year = semester === 'Ganjil' ? startYear : endYear;

  return monthNums.map((num) => {
    const mm = String(num).padStart(2, '0');
    return {
      monthKey: `${year}-${mm}`,
      shortLabel: MONTH_SHORT_ID[num - 1],
      fullLabel: `${MONTH_FULL_ID[num - 1]} ${year}`,
    };
  });
}

export function getAvailableAcademicYears(
  activeAcademicYear: string,
  sessions: AttendanceSession[]
): string[] {
  const years = new Set<string>();
  if (activeAcademicYear) years.add(activeAcademicYear);

  sessions.forEach((s) => {
    const m = (s.date || '').match(/^(\d{4})-(\d{2})/);
    if (!m) return;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    // Juli–Desember masuk TA y/(y+1), Januari–Juni masuk TA (y-1)/y
    const ay = mo >= 7 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
    years.add(ay);
  });

  return Array.from(years).sort((a, b) => b.localeCompare(a));
}

export function getAvailableMonthOptions(
  sessions: AttendanceSession[],
  activeSemester: SemesterType,
  activeAcademicYear: string
): { monthKey: string; label: string; sessionCount: number }[] {
  const counts = new Map<string, number>();
  sessions.forEach((s) => {
    const ym = (s.date || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym)) {
      counts.set(ym, (counts.get(ym) || 0) + 1);
    }
  });

  // Always include current semester months and current calendar month so dropdown is never empty
  const semMonths = getSemesterMonthDefs(activeSemester, activeAcademicYear);
  semMonths.forEach((m) => {
    if (!counts.has(m.monthKey)) counts.set(m.monthKey, 0);
  });
  const nowKey = new Date().toISOString().slice(0, 7);
  if (!counts.has(nowKey)) counts.set(nowKey, 0);

  return Array.from(counts.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([monthKey, sessionCount]) => ({
      monthKey,
      label: formatMonthKeyFull(monthKey),
      sessionCount,
    }));
}

function makeEmptyStats(): PeriodBucketStats {
  return { h: 0, s: 0, i: 0, a: 0, total: 0, pct: null };
}

function applyStatus(stats: PeriodBucketStats, status: AttendanceStatus): void {
  if (status === 'Hadir') stats.h += 1;
  else if (status === 'Sakit') stats.s += 1;
  else if (status === 'Izin') stats.i += 1;
  else if (status === 'Alpa') stats.a += 1;
  stats.total += 1;
}

function finalizePct(stats: PeriodBucketStats): void {
  stats.pct = stats.total > 0 ? Math.round((stats.h / stats.total) * 100) : null;
}

function shortDateDDMM(dateStr: string): string {
  const m = (dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateStr;
  return `${m[3]}/${m[2]}`;
}

export function statusCode(status: AttendanceStatus | undefined): string {
  if (status === 'Hadir') return 'H';
  if (status === 'Sakit') return 'S';
  if (status === 'Izin') return 'I';
  if (status === 'Alpa') return 'A';
  return '-';
}

export function computeAttendancePeriodRecap(
  students: ClassStudent[],
  sessions: AttendanceSession[],
  records: AttendanceRecord[],
  options: {
    mode: AttendanceRecapMode;
    selectedMonth: string; // YYYY-MM
    selectedSemester: SemesterType;
    selectedAcademicYear: string;
  }
): ComputedAttendanceRecap {
  const { mode, selectedMonth, selectedSemester, selectedAcademicYear } = options;
  const semesterMonths = getSemesterMonthDefs(selectedSemester, selectedAcademicYear);
  const semesterKeySet = new Set(semesterMonths.map((m) => m.monthKey));

  const sessionDateMap = new Map<string, string>();
  sessions.forEach((s) => sessionDateMap.set(s.id, s.date));

  const inPeriod = (dateStr: string) => {
    const ym = (dateStr || '').slice(0, 7);
    if (mode === 'monthly') return ym === selectedMonth;
    if (mode === 'semester') return semesterKeySet.has(ym);
    return true;
  };

  const filteredSessions = sessions
    .filter((s) => inPeriod(s.date))
    .sort((a, b) => a.date.localeCompare(b.date) || a.meetingNumber - b.meetingNumber);

  const filteredRecords = records.filter((r) => {
    const d = r.date || sessionDateMap.get(r.sessionId) || '';
    return inPeriod(d);
  });

  const meetingColumns: MeetingColumn[] = filteredSessions.map((s) => ({
    sessionId: s.id,
    date: s.date,
    meetingNumber: s.meetingNumber,
    shortLabel: `P${s.meetingNumber}`,
    dateLabel: shortDateDDMM(s.date),
    topicSummary: s.topicSummary,
  }));

  // Monthly summary across the 6 months of selected semester
  const monthlySummaryMap = new Map<string, MonthlySummaryItem>();
  semesterMonths.forEach((m) => {
    monthlySummaryMap.set(m.monthKey, {
      ...m,
      sessionCount: 0,
      ...makeEmptyStats(),
    });
  });

  sessions.forEach((s) => {
    const ym = (s.date || '').slice(0, 7);
    const bucket = monthlySummaryMap.get(ym);
    if (bucket) {
      bucket.sessionCount += 1;
    }
  });

  records.forEach((r) => {
    const ym = (r.date || sessionDateMap.get(r.sessionId) || '').slice(0, 7);
    const bucket = monthlySummaryMap.get(ym);
    if (bucket) {
      applyStatus(bucket, r.status);
    }
  });

  const monthlySummary = semesterMonths.map((m) => {
    const bucket = monthlySummaryMap.get(m.monthKey)!;
    finalizePct(bucket);
    return bucket;
  });

  // Per-student aggregation
  const orderedStudents = normalizeStudentsByName(students);
  const rowMap = new Map<string, StudentPeriodRecapRow>();
  orderedStudents.forEach((st) => {
    const byMonth: Record<string, PeriodBucketStats> = {};
    semesterMonths.forEach((m) => {
      byMonth[m.monthKey] = makeEmptyStats();
    });
    rowMap.set(st.uid, {
      student: st,
      ...makeEmptyStats(),
      byMonth,
      bySession: {},
    });
  });

  let totalH = 0;
  let totalS = 0;
  let totalI = 0;
  let totalA = 0;

  filteredRecords.forEach((r) => {
    const row = rowMap.get(r.studentUid);
    if (row) {
      applyStatus(row, r.status);
      row.bySession[r.sessionId] = r.status;
      const ym = (r.date || sessionDateMap.get(r.sessionId) || '').slice(0, 7);
      if (row.byMonth[ym]) {
        applyStatus(row.byMonth[ym], r.status);
      }
    }
    if (r.status === 'Hadir') totalH += 1;
    else if (r.status === 'Sakit') totalS += 1;
    else if (r.status === 'Izin') totalI += 1;
    else if (r.status === 'Alpa') totalA += 1;
  });

  const rows = orderedStudents.map((st) => {
    const row = rowMap.get(st.uid)!;
    finalizePct(row);
    semesterMonths.forEach((m) => finalizePct(row.byMonth[m.monthKey]));
    return row;
  });

  const totalRecords = totalH + totalS + totalI + totalA;
  const avgPct = totalRecords > 0 ? Math.round((totalH / totalRecords) * 100) : null;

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
    meetingColumns,
    rows,
    filteredSessions,
    totals: {
      sessionCount: filteredSessions.length,
      h: totalH,
      s: totalS,
      i: totalI,
      a: totalA,
      totalRecords,
      avgPct,
    },
  };
}

function autoFitColumns(ws: XLSX.WorkSheet, rows: (string | number)[][]): void {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, idx) => {
      const len = String(cell ?? '').length;
      const w = Math.min(40, Math.max(6, len + 2));
      if (!widths[idx] || w > widths[idx]) widths[idx] = w;
    });
  }
  ws['!cols'] = widths.map((wch) => ({ wch }));
}

export function exportAttendanceRecapCSV(className: string, recap: ComputedAttendanceRecap): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  let headers: string[] = [];
  let dataRows: (string | number)[][] = [];

  if (recap.mode === 'semester') {
    headers = [
      'No',
      'Nama Siswa',
      'NIS',
      ...recap.semesterMonths.map((m) => `${m.shortLabel} (%)`),
      'Hadir',
      'Sakit',
      'Izin',
      'Alpa',
      'Persentase (%)',
    ];
    dataRows = recap.rows.map((r) => [
      r.student.absenNumber,
      r.student.displayName,
      r.student.nis || '',
      ...recap.semesterMonths.map((m) => {
        const mb = r.byMonth[m.monthKey];
        return mb && mb.pct !== null ? `${mb.pct}%` : '-';
      }),
      r.h,
      r.s,
      r.i,
      r.a,
      r.pct !== null ? `${r.pct}%` : '-',
    ]);
  } else if (recap.mode === 'monthly') {
    headers = [
      'No',
      'Nama Siswa',
      'NIS',
      ...recap.meetingColumns.map((c) => `${c.shortLabel} (${c.dateLabel})`),
      'Hadir',
      'Sakit',
      'Izin',
      'Alpa',
      'Persentase (%)',
    ];
    dataRows = recap.rows.map((r) => [
      r.student.absenNumber,
      r.student.displayName,
      r.student.nis || '',
      ...recap.meetingColumns.map((c) => statusCode(r.bySession[c.sessionId])),
      r.h,
      r.s,
      r.i,
      r.a,
      r.pct !== null ? `${r.pct}%` : '-',
    ]);
  } else {
    headers = ['No', 'Nama Siswa', 'NIS', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Persentase (%)'];
    dataRows = recap.rows.map((r) => [
      r.student.absenNumber,
      r.student.displayName,
      r.student.nis || '',
      r.h,
      r.s,
      r.i,
      r.a,
      r.pct !== null ? `${r.pct}%` : '-',
    ]);
  }

  const lines = [
    [`Rekap Absensi Kelas ${className} - ${recap.periodLabel}`].map(escapeCell).join(','),
    headers.map(escapeCell).join(','),
    ...dataRows.map((row) => row.map(escapeCell).join(',')),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Rekap_Absensi_${className.replace(/\s+/g, '_')}_${recap.periodFileSlug}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportAttendanceRecapExcel(className: string, recap: ComputedAttendanceRecap): void {
  const wb = XLSX.utils.book_new();
  const safeClass = className.replace(/[\\/?*[\]:]/g, ' ').trim();

  if (recap.mode === 'semester') {
    const mainRows: (string | number)[][] = [
      [`REKAP ABSENSI SEMESTER — KELAS ${className.toUpperCase()}`],
      [`Periode: ${recap.periodLabel}`, `Total Pertemuan: ${recap.totals.sessionCount}`],
      [],
      [
        'No',
        'Nama Siswa',
        'NIS',
        ...recap.semesterMonths.map((m) => `${m.shortLabel} (%)`),
        'Hadir',
        'Sakit',
        'Izin',
        'Alpa',
        'Total Sesi',
        'Kehadiran (%)',
      ],
      ...recap.rows.map((r) => [
        r.student.absenNumber,
        r.student.displayName,
        r.student.nis || '',
        ...recap.semesterMonths.map((m) => {
          const mb = r.byMonth[m.monthKey];
          return mb && mb.pct !== null ? mb.pct : '-';
        }),
        r.h,
        r.s,
        r.i,
        r.a,
        r.total,
        r.pct !== null ? r.pct : '-',
      ]),
      [
        '',
        'TOTAL / RATA-RATA',
        '',
        ...recap.monthlySummary.map((ms) => (ms.pct !== null ? ms.pct : '-')),
        recap.totals.h,
        recap.totals.s,
        recap.totals.i,
        recap.totals.a,
        recap.totals.totalRecords,
        recap.totals.avgPct !== null ? recap.totals.avgPct : '-',
      ],
    ];
    const wsMain = XLSX.utils.aoa_to_sheet(mainRows);
    autoFitColumns(wsMain, mainRows);
    XLSX.utils.book_append_sheet(wb, wsMain, `Rekap_${safeClass}`.slice(0, 31));

    const monthlyRows: (string | number)[][] = [
      [`RINGKASAN KEHADIRAN BULANAN — ${recap.periodLabel}`],
      [],
      ['Bulan', 'Jumlah Pertemuan', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Total Catatan', 'Kehadiran (%)'],
      ...recap.monthlySummary.map((ms) => [
        ms.fullLabel,
        ms.sessionCount,
        ms.h,
        ms.s,
        ms.i,
        ms.a,
        ms.total,
        ms.pct !== null ? ms.pct : '-',
      ]),
    ];
    const wsMonthly = XLSX.utils.aoa_to_sheet(monthlyRows);
    autoFitColumns(wsMonthly, monthlyRows);
    XLSX.utils.book_append_sheet(wb, wsMonthly, 'Ringkasan_Bulanan');
  } else if (recap.mode === 'monthly') {
    const summaryRows: (string | number)[][] = [
      [`REKAP ABSENSI BULANAN — KELAS ${className.toUpperCase()}`],
      [`Periode: ${recap.periodLabel}`, `Total Pertemuan: ${recap.totals.sessionCount}`],
      [],
      ['No', 'Nama Siswa', 'NIS', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Total Sesi', 'Kehadiran (%)'],
      ...recap.rows.map((r) => [
        r.student.absenNumber,
        r.student.displayName,
        r.student.nis || '',
        r.h,
        r.s,
        r.i,
        r.a,
        r.total,
        r.pct !== null ? r.pct : '-',
      ]),
      [
        '',
        'TOTAL / RATA-RATA',
        '',
        recap.totals.h,
        recap.totals.s,
        recap.totals.i,
        recap.totals.a,
        recap.totals.totalRecords,
        recap.totals.avgPct !== null ? recap.totals.avgPct : '-',
      ],
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    autoFitColumns(wsSummary, summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, `Rekap_${safeClass}`.slice(0, 31));

    if (recap.meetingColumns.length > 0) {
      const matrixRows: (string | number)[][] = [
        [`RINCIAN PER PERTEMUAN — ${recap.periodLabel} (H=Hadir, S=Sakit, I=Izin, A=Alpa)`],
        [],
        [
          'No',
          'Nama Siswa',
          ...recap.meetingColumns.map((c) => `${c.shortLabel} (${c.dateLabel})`),
          'H',
          'S',
          'I',
          'A',
          '%',
        ],
        ...recap.rows.map((r) => [
          r.student.absenNumber,
          r.student.displayName,
          ...recap.meetingColumns.map((c) => statusCode(r.bySession[c.sessionId])),
          r.h,
          r.s,
          r.i,
          r.a,
          r.pct !== null ? r.pct : '-',
        ]),
      ];
      const wsMatrix = XLSX.utils.aoa_to_sheet(matrixRows);
      autoFitColumns(wsMatrix, matrixRows);
      XLSX.utils.book_append_sheet(wb, wsMatrix, 'Rincian_Pertemuan');
    }
  } else {
    const allRows: (string | number)[][] = [
      [`REKAP ABSENSI KESELURUHAN — KELAS ${className.toUpperCase()}`],
      [`Total Pertemuan: ${recap.totals.sessionCount}`],
      [],
      ['No', 'Nama Siswa', 'NIS', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Total Sesi', 'Kehadiran (%)'],
      ...recap.rows.map((r) => [
        r.student.absenNumber,
        r.student.displayName,
        r.student.nis || '',
        r.h,
        r.s,
        r.i,
        r.a,
        r.total,
        r.pct !== null ? r.pct : '-',
      ]),
    ];
    const wsAll = XLSX.utils.aoa_to_sheet(allRows);
    autoFitColumns(wsAll, allRows);
    XLSX.utils.book_append_sheet(wb, wsAll, `Rekap_${safeClass}`.slice(0, 31));
  }

  XLSX.writeFile(wb, `Rekap_Absensi_${className.replace(/\s+/g, '_')}_${recap.periodFileSlug}.xlsx`);
}

export interface AttendancePdfOptions {
  schoolName?: string;
  teacherName?: string;
  teacherNip?: string;
}

export function exportAttendanceRecapPDF(
  className: string,
  recap: ComputedAttendanceRecap,
  appName: string,
  options?: AttendancePdfOptions
): void {
  const schoolName = options?.schoolName || DEFAULT_SCHOOL_NAME;
  const teacherName = options?.teacherName || DEFAULT_MATH_TEACHER_NAME;
  const teacherNip = options?.teacherNip || '';

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const startY = drawPdfReportHeader(doc, {
    schoolName,
    title: 'Rekapitulasi Absensi Siswa',
    subtitle: `Mata Pelajaran: Matematika  •  Kelas: ${className}  •  ${recap.periodLabel}`,
    metaLine: `Total Pertemuan: ${recap.totals.sessionCount}  •  Jumlah Siswa: ${recap.rows.length}  •  Rata-rata Kehadiran: ${
      recap.totals.avgPct !== null ? `${recap.totals.avgPct}%` : '—'
    }`,
    marginX: 14,
    topY: 12,
  });

  // Build table columns
  let headRow: string[] = [];
  let bodyRows: (string | number)[][] = [];
  let showLegend = false;

  if (recap.mode === 'semester') {
    headRow = [
      'No',
      'Nama Siswa',
      ...recap.semesterMonths.map((m) => `${m.shortLabel}\n(%)`),
      'H',
      'S',
      'I',
      'A',
      '%',
    ];
    bodyRows = recap.rows.map((r) => [
      r.student.absenNumber,
      r.student.displayName,
      ...recap.semesterMonths.map((m) => {
        const mb = r.byMonth[m.monthKey];
        return mb && mb.pct !== null ? `${mb.pct}%` : '—';
      }),
      r.h,
      r.s,
      r.i,
      r.a,
      r.pct !== null ? `${r.pct}%` : '—',
    ]);
    bodyRows.push([
      '',
      'TOTAL / RATA-RATA',
      ...recap.monthlySummary.map((ms) => (ms.pct !== null ? `${ms.pct}%` : '—')),
      recap.totals.h,
      recap.totals.s,
      recap.totals.i,
      recap.totals.a,
      recap.totals.avgPct !== null ? `${recap.totals.avgPct}%` : '—',
    ]);
    showLegend = true;
  } else if (recap.mode === 'monthly' && recap.meetingColumns.length > 0 && recap.meetingColumns.length <= 16) {
    headRow = [
      'No',
      'Nama Siswa',
      ...recap.meetingColumns.map((c) => `${c.shortLabel}\n${c.dateLabel}`),
      'H',
      'S',
      'I',
      'A',
      '%',
    ];
    bodyRows = recap.rows.map((r) => [
      r.student.absenNumber,
      r.student.displayName,
      ...recap.meetingColumns.map((c) => statusCode(r.bySession[c.sessionId])),
      r.h,
      r.s,
      r.i,
      r.a,
      r.pct !== null ? `${r.pct}%` : '—',
    ]);
    bodyRows.push([
      '',
      'TOTAL / RATA-RATA',
      ...recap.meetingColumns.map(() => ''),
      recap.totals.h,
      recap.totals.s,
      recap.totals.i,
      recap.totals.a,
      recap.totals.avgPct !== null ? `${recap.totals.avgPct}%` : '—',
    ]);
    showLegend = true;
  } else {
    headRow = ['No', 'Nama Siswa', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Total Sesi', 'Kehadiran (%)'];
    bodyRows = recap.rows.map((r) => [
      r.student.absenNumber,
      r.student.displayName,
      r.h,
      r.s,
      r.i,
      r.a,
      r.total,
      r.pct !== null ? `${r.pct}%` : '—',
    ]);
    bodyRows.push([
      '',
      'TOTAL / RATA-RATA',
      recap.totals.h,
      recap.totals.s,
      recap.totals.i,
      recap.totals.a,
      recap.totals.totalRecords,
      recap.totals.avgPct !== null ? `${recap.totals.avgPct}%` : '—',
    ]);
  }

  const isCompactMatrix = recap.mode === 'monthly' && recap.meetingColumns.length > 10;
  const manyStudents = recap.rows.length > 32;

  autoTable(doc, {
    startY,
    margin: { left: 14, right: 14, top: 14, bottom: 18 },
    showHead: 'everyPage',
    head: [headRow],
    body: bodyRows,
    theme: 'grid',
    styles: {
      fontSize: isCompactMatrix ? 7.2 : manyStudents ? 7.5 : 8.2,
      cellPadding: manyStudents ? 1.6 : 2.1,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [16, 42, 92], // navy-900
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'left', cellWidth: isCompactMatrix ? 48 : 66 },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === bodyRows.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [241, 245, 249];
      }
      if (data.section === 'body' && data.column.index >= 2) {
        data.cell.styles.halign = 'center';
      }
    },
  });

  drawPdfTeacherSignature(doc, {
    teacherName,
    teacherNip,
    afterTableY: getLastAutoTableFinalY(doc, startY + 60),
    leftNote: showLegend
      ? 'Keterangan: H = Hadir  •  S = Sakit  •  I = Izin  •  A = Alpa'
      : undefined,
    marginX: 14,
    footerReserve: 16,
  });

  drawPdfPageFooters(doc, { appName, schoolName, marginX: 14 });

  doc.save(`Rekap_Absensi_${className.replace(/\s+/g, '_')}_${recap.periodFileSlug}.pdf`);
}
