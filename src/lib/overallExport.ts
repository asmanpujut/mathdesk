import { collection, collectionGroup, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { auth, db, sanitizeId } from './firebase';
import {
  evaluateKktpResult,
  generateCompetencyDescription,
  KKTP_APPROACH_META,
  normalizeAveragesForDisplay,
  PPA_2025_DEFAULT_INTERVAL_RANGES,
  PPA_2025_DEFAULT_WEIGHTS,
  sanitizeIntervalRanges,
} from './grading';
import {
  DEFAULT_MATH_TEACHER_NAME,
  DEFAULT_SCHOOL_NAME,
  drawPdfPageFooters,
  drawPdfReportHeader,
  drawPdfTeacherSignature,
  getLastAutoTableFinalY,
} from './pdfPrintHelpers';
import { normalizeStudentsByName } from './studentOrder';
import type {
  AcademicSettings,
  AttendanceRecord,
  Classroom,
  ClassStudent,
  FinalGrade,
  GradeConfig,
  KktpApproach,
  KktpIntervalRanges,
} from '../types/lms';

export interface OverallStudentRow {
  absenNumber: number;
  studentUid: string;
  studentName: string;
  className: string;
  awal: number;
  formatif: number;
  sumatifLm: number;
  sumatifAs: number;
  finalScore: number;
  kktpApproachLabel: string;
  kktpLabel: string;
  kktpStatus: string;
  isAchieved: boolean;
  learningStage: string;
  followUp: string;
  teacherFeedback: string;
  description: string;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  totalAttendanceRecords: number;
  attendancePct: number;
}

export interface OverallClassSummary {
  classId: string;
  className: string;
  gradeLevel: string;
  waliKelasName: string;
  studentCount: number;
  scoredCount: number;
  kktpApproach: KktpApproach;
  kktpApproachLabel: string;
  kktpThreshold: number;
  intervalRanges: KktpIntervalRanges;
  weightLm: number;
  weightAs: number;
  avgScore: number;
  highestScore: number;
  lowestScore: number;
  achievedCount: number;
  notAchievedCount: number;
  achievedPct: number;
  sessionCount: number;
  totalHadir: number;
  totalSakit: number;
  totalIzin: number;
  totalAlpa: number;
  attendancePct: number;
  students: OverallStudentRow[];
}

export interface OverallRecapDataset {
  appName: string;
  schoolName: string;
  teacherName: string;
  teacherNip: string;
  semester: string;
  academicYear: string;
  exportedAt: string;
  classes: OverallClassSummary[];
  totals: {
    classCount: number;
    studentCount: number;
    scoredCount: number;
    avgScore: number;
    achievedCount: number;
    notAchievedCount: number;
    achievedPct: number;
    sessionCount: number;
    totalHadir: number;
    totalSakit: number;
    totalIzin: number;
    totalAlpa: number;
    attendancePct: number;
  };
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function autoFitColumns(ws: XLSX.WorkSheet, rows: (string | number)[][]): void {
  const colWidths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, idx) => {
      const len = String(cell ?? '').length;
      const bounded = Math.min(48, Math.max(8, len + 2));
      if (!colWidths[idx] || bounded > colWidths[idx]) {
        colWidths[idx] = bounded;
      }
    });
  }
  ws['!cols'] = colWidths.map((wch) => ({ wch }));
}

function makeUniqueSheetName(raw: string, used: Set<string>): string {
  const cleaned = raw.replace(/[\\/?*[\]:]/g, ' ').trim() || 'Kelas';
  let candidate = cleaned.slice(0, 31);
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = `_${counter}`;
    candidate = cleaned.slice(0, 31 - suffix.length) + suffix;
    counter += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export async function loadOverallRecapData(
  classes: Classroom[],
  academicSettings: AcademicSettings,
  appName: string,
  teacher?: { name: string; nip?: string }
): Promise<OverallRecapDataset> {
  if (!auth.currentUser) {
    throw new Error('Pengguna belum masuk.');
  }

  const classSummaries: OverallClassSummary[] = await Promise.all(
    classes.map(async (cls) => {
      const [stSnap, cfgSnap, fgSnap, sessSnap, recSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'classes', cls.id, 'students'),
            orderBy('absenNumber', 'asc'),
            limit(120)
          )
        ),
        getDoc(doc(db, 'grade_configs', cls.id)),
        getDocs(query(collection(db, 'final_grades'), where('classId', '==', cls.id), limit(120))),
        getDocs(
          query(collection(db, 'attendance_sessions'), where('classId', '==', cls.id), limit(120))
        ),
        getDocs(
          query(collectionGroup(db, 'records'), where('classId', '==', cls.id), limit(1000))
        ),
      ]);

      const students = normalizeStudentsByName(stSnap.docs.map((d) => d.data() as ClassStudent));
      const fgMap = new Map<string, FinalGrade>();
      fgSnap.docs.forEach((d) => {
        const fg = { id: d.id, ...(d.data() as Omit<FinalGrade, 'id'>) };
        fgMap.set(fg.studentUid, fg);
      });

      const cfg = cfgSnap.exists() ? (cfgSnap.data() as GradeConfig) : null;
      const kktpApproach: KktpApproach = cfg?.kktpApproach || 'interval';
      const intervalRanges = sanitizeIntervalRanges(cfg?.intervalRanges, cfg?.kkm);
      const kktpThreshold = intervalRanges.tier2Max + 1;
      const weightLm =
        cfg && (Number(cfg.weights?.pts ?? 0) + Number(cfg.weights?.pas ?? 0)) > 0
          ? Number(cfg.weights?.pts ?? 0)
          : PPA_2025_DEFAULT_WEIGHTS.pts;
      const weightAs =
        cfg && (Number(cfg.weights?.pts ?? 0) + Number(cfg.weights?.pas ?? 0)) > 0
          ? Number(cfg.weights?.pas ?? 0)
          : PPA_2025_DEFAULT_WEIGHTS.pas;
      const kktpApproachLabel = KKTP_APPROACH_META[kktpApproach].label;

      // Aggregate attendance records per student
      const attMap = new Map<string, { hadir: number; sakit: number; izin: number; alpa: number }>();
      let totalHadir = 0;
      let totalSakit = 0;
      let totalIzin = 0;
      let totalAlpa = 0;

      recSnap.docs.forEach((d) => {
        const r = d.data() as AttendanceRecord;
        const curr = attMap.get(r.studentUid) || { hadir: 0, sakit: 0, izin: 0, alpa: 0 };
        if (r.status === 'Hadir') {
          curr.hadir += 1;
          totalHadir += 1;
        } else if (r.status === 'Sakit') {
          curr.sakit += 1;
          totalSakit += 1;
        } else if (r.status === 'Izin') {
          curr.izin += 1;
          totalIzin += 1;
        } else if (r.status === 'Alpa') {
          curr.alpa += 1;
          totalAlpa += 1;
        }
        attMap.set(r.studentUid, curr);
      });

      const studentRows: OverallStudentRow[] = students.map((st) => {
        const fg = fgMap.get(st.uid);
        const norm = normalizeAveragesForDisplay(fg?.averages);
        const finalScore = fg?.finalScore ?? 0;
        const tier = evaluateKktpResult(finalScore, kktpApproach, kktpThreshold, intervalRanges);
        const desc = generateCompetencyDescription(
          fg?.averages,
          finalScore,
          kktpThreshold,
          kktpApproach,
          intervalRanges
        );
        const att = attMap.get(st.uid) || { hadir: 0, sakit: 0, izin: 0, alpa: 0 };
        const attTotal = att.hadir + att.sakit + att.izin + att.alpa;
        const attendancePct = attTotal > 0 ? round1((att.hadir / attTotal) * 100) : 0;

        return {
          absenNumber: st.absenNumber,
          studentUid: st.uid,
          studentName: st.displayName,
          className: cls.name,
          awal: norm.awal,
          formatif: norm.formatif,
          sumatifLm: norm.pts,
          sumatifAs: norm.pas,
          finalScore,
          kktpApproachLabel,
          kktpLabel:
            kktpApproach === 'interval' ? `${tier.label} (${tier.rangeLabel})` : tier.label,
          kktpStatus: tier.statusLabel,
          isAchieved: tier.isAchieved,
          learningStage: tier.learningStage,
          followUp: tier.followUp,
          teacherFeedback: fg?.teacherFeedback || '',
          description: desc,
          hadir: att.hadir,
          sakit: att.sakit,
          izin: att.izin,
          alpa: att.alpa,
          totalAttendanceRecords: attTotal,
          attendancePct,
        };
      });

      const scores = studentRows.map((r) => r.finalScore);
      const scoredCount = students.filter((st) => fgMap.has(st.uid)).length;
      const avgScore =
        studentRows.length > 0
          ? round1(scores.reduce((a, b) => a + b, 0) / studentRows.length)
          : 0;
      const highestScore = scores.length > 0 ? Math.max(...scores) : 0;
      const lowestScore = scores.length > 0 ? Math.min(...scores) : 0;
      const achievedCount = studentRows.filter((r) => r.isAchieved).length;
      const notAchievedCount = studentRows.length - achievedCount;
      const achievedPct =
        studentRows.length > 0 ? round1((achievedCount / studentRows.length) * 100) : 0;

      const classAttTotal = totalHadir + totalSakit + totalIzin + totalAlpa;
      const classAttendancePct =
        classAttTotal > 0 ? round1((totalHadir / classAttTotal) * 100) : 0;

      return {
        classId: cls.id,
        className: cls.name,
        gradeLevel: cls.gradeLevel,
        waliKelasName: cls.waliKelasName || 'Belum ditetapkan',
        studentCount: studentRows.length,
        scoredCount,
        kktpApproach,
        kktpApproachLabel,
        kktpThreshold,
        intervalRanges: cfg ? intervalRanges : { ...PPA_2025_DEFAULT_INTERVAL_RANGES },
        weightLm,
        weightAs,
        avgScore,
        highestScore,
        lowestScore,
        achievedCount,
        notAchievedCount,
        achievedPct,
        sessionCount: sessSnap.size,
        totalHadir,
        totalSakit,
        totalIzin,
        totalAlpa,
        attendancePct: classAttendancePct,
        students: studentRows,
      };
    })
  );

  const studentCount = classSummaries.reduce((a, c) => a + c.studentCount, 0);
  const scoredCount = classSummaries.reduce((a, c) => a + c.scoredCount, 0);
  const allStudents = classSummaries.flatMap((c) => c.students);
  const avgScore =
    allStudents.length > 0
      ? round1(allStudents.reduce((a, s) => a + s.finalScore, 0) / allStudents.length)
      : 0;
  const achievedCount = classSummaries.reduce((a, c) => a + c.achievedCount, 0);
  const notAchievedCount = studentCount - achievedCount;
  const achievedPct = studentCount > 0 ? round1((achievedCount / studentCount) * 100) : 0;
  const sessionCount = classSummaries.reduce((a, c) => a + c.sessionCount, 0);
  const totalHadir = classSummaries.reduce((a, c) => a + c.totalHadir, 0);
  const totalSakit = classSummaries.reduce((a, c) => a + c.totalSakit, 0);
  const totalIzin = classSummaries.reduce((a, c) => a + c.totalIzin, 0);
  const totalAlpa = classSummaries.reduce((a, c) => a + c.totalAlpa, 0);
  const grandAttTotal = totalHadir + totalSakit + totalIzin + totalAlpa;
  const attendancePct = grandAttTotal > 0 ? round1((totalHadir / grandAttTotal) * 100) : 0;

  return {
    appName,
    schoolName: DEFAULT_SCHOOL_NAME,
    teacherName: teacher?.name?.trim() || DEFAULT_MATH_TEACHER_NAME,
    teacherNip: teacher?.nip?.trim() || '',
    semester: academicSettings.activeSemester,
    academicYear: academicSettings.academicYear,
    exportedAt: new Date().toLocaleString('id-ID', {
      dateStyle: 'long',
      timeStyle: 'short',
    }),
    classes: classSummaries,
    totals: {
      classCount: classSummaries.length,
      studentCount,
      scoredCount,
      avgScore,
      achievedCount,
      notAchievedCount,
      achievedPct,
      sessionCount,
      totalHadir,
      totalSakit,
      totalIzin,
      totalAlpa,
      attendancePct,
    },
  };
}

export function exportOverallRecapToExcel(data: OverallRecapDataset): void {
  const wb = XLSX.utils.book_new();
  const usedSheetNames = new Set<string>();

  // 1. Sheet Ringkasan Per Kelas
  const summaryRows: (string | number)[][] = [
    [`REKAPITULASI NILAI & ABSENSI KESELURUHAN — ${data.appName.toUpperCase()}`],
    [`Satuan Pendidikan: ${data.schoolName} | Semester ${data.semester} | TA ${data.academicYear}`],
    [`Acuan: Panduan Pembelajaran dan Asesmen (PPA) Edisi Revisi 2025 (BSKAP Kemendikdasmen RI)`],
    [`Diekspor pada: ${data.exportedAt}`],
    [],
    [
      'No',
      'Kelas',
      'Tingkat',
      'Wali Kelas',
      'Jml Murid',
      'Ternilai',
      'Pendekatan KKTP',
      'Ambang KKTP',
      'Bobot Sumatif LM/AS',
      'Rata-Rata Sumatif',
      'Mencapai KKTP',
      'Belum Mencapai',
      '% Ketuntasan',
      'Skor Tertinggi',
      'Skor Terendah',
      'Jml Pertemuan',
      'Total Hadir',
      'Sakit',
      'Izin',
      'Alpa',
      '% Kehadiran',
    ],
  ];

  data.classes.forEach((cls, idx) => {
    summaryRows.push([
      idx + 1,
      cls.className,
      cls.gradeLevel,
      cls.waliKelasName,
      cls.studentCount,
      cls.scoredCount,
      cls.kktpApproachLabel,
      cls.kktpThreshold,
      `${cls.weightLm}% / ${cls.weightAs}%`,
      cls.avgScore,
      cls.achievedCount,
      cls.notAchievedCount,
      `${cls.achievedPct}%`,
      cls.highestScore,
      cls.lowestScore,
      cls.sessionCount,
      cls.totalHadir,
      cls.totalSakit,
      cls.totalIzin,
      cls.totalAlpa,
      `${cls.attendancePct}%`,
    ]);
  });

  summaryRows.push([
    '',
    'TOTAL / RATA-RATA KESELURUHAN',
    '',
    '',
    data.totals.studentCount,
    data.totals.scoredCount,
    '',
    '',
    '',
    data.totals.avgScore,
    data.totals.achievedCount,
    data.totals.notAchievedCount,
    `${data.totals.achievedPct}%`,
    '',
    '',
    data.totals.sessionCount,
    data.totals.totalHadir,
    data.totals.totalSakit,
    data.totals.totalIzin,
    data.totals.totalAlpa,
    `${data.totals.attendancePct}%`,
  ]);

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  autoFitColumns(wsSummary, summaryRows);
  XLSX.utils.book_append_sheet(
    wb,
    wsSummary,
    makeUniqueSheetName('Ringkasan_Per_Kelas', usedSheetNames)
  );

  // 2. Sheet Rekap Semua Murid (Nilai PPA 2025 + Absensi)
  const masterHeaders = [
    'Kelas',
    'No Absen',
    'Nama Murid',
    'Asesmen Awal',
    'Asesmen Formatif',
    'Sumatif LM',
    'Sumatif AS',
    'Skor Akhir (Sumatif)',
    'Pendekatan KKTP',
    'Capaian KKTP',
    'Status Ketuntasan',
    'Tahap Belajar',
    'Rekomendasi Tindak Lanjut',
    'Umpan Balik Guru',
    'Deskripsi Capaian (PPA 2025)',
    'Hadir',
    'Sakit',
    'Izin',
    'Alpa',
    '% Kehadiran',
  ];

  const masterRows: (string | number)[][] = [masterHeaders];
  data.classes.forEach((cls) => {
    cls.students.forEach((st) => {
      masterRows.push([
        cls.className,
        st.absenNumber,
        st.studentName,
        st.awal,
        st.formatif,
        st.sumatifLm,
        st.sumatifAs,
        st.finalScore,
        st.kktpApproachLabel,
        st.kktpLabel,
        st.kktpStatus,
        st.learningStage,
        st.followUp,
        st.teacherFeedback,
        st.description,
        st.hadir,
        st.sakit,
        st.izin,
        st.alpa,
        `${st.attendancePct}%`,
      ]);
    });
  });

  const wsMaster = XLSX.utils.aoa_to_sheet(masterRows);
  autoFitColumns(wsMaster, masterRows);
  XLSX.utils.book_append_sheet(
    wb,
    wsMaster,
    makeUniqueSheetName('Rekap_Semua_Murid', usedSheetNames)
  );

  // 3. Sheet Individual Per Kelas (maks. 25 kelas agar tetap ringan)
  data.classes.slice(0, 25).forEach((cls) => {
    const classRows: (string | number)[][] = [
      [`REKAPITULASI NILAI & ABSENSI — KELAS ${cls.className.toUpperCase()}`],
      [
        `Wali Kelas: ${cls.waliKelasName} | Semester ${data.semester} | TA ${data.academicYear} | Jml Pertemuan: ${cls.sessionCount}`,
      ],
      [
        `Pendekatan KKTP: ${cls.kktpApproachLabel} (Ambang ${cls.kktpThreshold}) | Bobot Sumatif: LM ${cls.weightLm}% / AS ${cls.weightAs}%`,
      ],
      [
        `Rata-Rata Kelas: ${cls.avgScore} | Mencapai KKTP: ${cls.achievedCount}/${cls.studentCount} (${cls.achievedPct}%) | Kehadiran: ${cls.attendancePct}%`,
      ],
      [],
      [
        'No',
        'Nama Murid',
        'Asesmen Awal',
        'Asesmen Formatif',
        'Sumatif LM',
        'Sumatif AS',
        'Skor Akhir',
        'Capaian KKTP',
        'Status Ketuntasan',
        'Tahap Belajar',
        'Hadir',
        'Sakit',
        'Izin',
        'Alpa',
        '% Hadir',
        'Umpan Balik / Tindak Lanjut Guru',
        'Deskripsi Capaian (PPA 2025)',
      ],
    ];

    cls.students.forEach((st) => {
      classRows.push([
        st.absenNumber,
        st.studentName,
        st.awal,
        st.formatif,
        st.sumatifLm,
        st.sumatifAs,
        st.finalScore,
        st.kktpLabel,
        st.kktpStatus,
        st.learningStage,
        st.hadir,
        st.sakit,
        st.izin,
        st.alpa,
        `${st.attendancePct}%`,
        st.teacherFeedback,
        st.description,
      ]);
    });

    const wsClass = XLSX.utils.aoa_to_sheet(classRows);
    autoFitColumns(wsClass, classRows);
    XLSX.utils.book_append_sheet(
      wb,
      wsClass,
      makeUniqueSheetName(`Kelas ${cls.className}`, usedSheetNames)
    );
  });

  const safeSem = sanitizeId(data.semester);
  const safeYear = sanitizeId(data.academicYear.replace('/', '-'));
  XLSX.writeFile(wb, `Rekap_Keseluruhan_PPA2025_${safeSem}_${safeYear}.xlsx`);
}

export function exportOverallRecapToPdf(data: OverallRecapDataset): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // --- HALAMAN 1: RINGKASAN PER KELAS ---
  const p1StartY = drawPdfReportHeader(doc, {
    schoolName: data.schoolName,
    title: 'Rekapitulasi Nilai & Absensi Siswa',
    subtitle: `Mata Pelajaran: Matematika  •  Ringkasan Seluruh Kelas  •  Semester ${data.semester}  •  TA ${data.academicYear}`,
    metaLine: `Acuan: PPA Edisi Revisi 2025 (BSKAP Kemendikdasmen RI)  •  Diekspor: ${data.exportedAt}`,
    marginX: 14,
    topY: 12,
  });

  // KPI strip boxes
  const kpis = [
    { label: 'Total Kelas', value: `${data.totals.classCount}` },
    { label: 'Total Murid', value: `${data.totals.studentCount}` },
    { label: 'Rata-Rata Sumatif', value: `${data.totals.avgScore}` },
    { label: 'Ketuntasan KKTP', value: `${data.totals.achievedPct}%` },
    { label: 'Kehadiran Keseluruhan', value: `${data.totals.attendancePct}%` },
  ];
  const boxW = (pageWidth - 28 - 16) / 5;
  const kpiY = p1StartY + 1;
  kpis.forEach((k, idx) => {
    const x = 14 + idx * (boxW + 4);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x, kpiY, boxW, 13, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k.label, x + 3, kpiY + 4.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(16, 42, 92);
    doc.text(k.value, x + 3, kpiY + 10.6);
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(16, 42, 92);
  doc.text('Ringkasan Nilai & Absensi per Kelas', 14, kpiY + 19);

  autoTable(doc, {
    startY: kpiY + 21.5,
    margin: { left: 14, right: 14, top: 14, bottom: 18 },
    showHead: 'everyPage',
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [16, 42, 92], // navy-900
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    head: [
      [
        'No',
        'Kelas',
        'Wali Kelas',
        'Murid',
        'Pendekatan KKTP',
        'Ambang',
        'Rata² Sumatif',
        'Tuntas KKTP',
        '% Tuntas',
        'Sesi',
        'H',
        'S',
        'I',
        'A',
        '% Hadir',
      ],
    ],
    body: [
      ...data.classes.map((cls, i) => [
        String(i + 1),
        cls.className,
        cls.waliKelasName,
        String(cls.studentCount),
        cls.kktpApproachLabel,
        String(cls.kktpThreshold),
        String(cls.avgScore),
        `${cls.achievedCount}/${cls.studentCount}`,
        `${cls.achievedPct}%`,
        String(cls.sessionCount),
        String(cls.totalHadir),
        String(cls.totalSakit),
        String(cls.totalIzin),
        String(cls.totalAlpa),
        `${cls.attendancePct}%`,
      ]),
      [
        '',
        'TOTAL / RATA-RATA',
        '',
        String(data.totals.studentCount),
        '',
        '',
        String(data.totals.avgScore),
        `${data.totals.achievedCount}/${data.totals.studentCount}`,
        `${data.totals.achievedPct}%`,
        String(data.totals.sessionCount),
        String(data.totals.totalHadir),
        String(data.totals.totalSakit),
        String(data.totals.totalIzin),
        String(data.totals.totalAlpa),
        `${data.totals.attendancePct}%`,
      ],
    ],
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      3: { halign: 'center', cellWidth: 13 },
      5: { halign: 'center', cellWidth: 14 },
      6: { halign: 'right', cellWidth: 18 },
      7: { halign: 'center', cellWidth: 19 },
      8: { halign: 'right', cellWidth: 15 },
      9: { halign: 'center', cellWidth: 11 },
      10: { halign: 'center', cellWidth: 10 },
      11: { halign: 'center', cellWidth: 10 },
      12: { halign: 'center', cellWidth: 10 },
      13: { halign: 'center', cellWidth: 10 },
      14: { halign: 'right', cellWidth: 15 },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body' && hookData.row.index === data.classes.length) {
        hookData.cell.styles.fontStyle = 'bold';
        hookData.cell.styles.fillColor = [226, 232, 240];
      }
    },
  });

  // Signature below summary table
  drawPdfTeacherSignature(doc, {
    teacherName: data.teacherName,
    teacherNip: data.teacherNip,
    afterTableY: getLastAutoTableFinalY(doc, 140),
    leftNote:
      'Catatan PPA Edisi Revisi 2025: Asesmen Awal & Formatif (Proses) berfungsi sebagai diagnostik dan umpan balik (tidak diberi bobot nilai rapor). Skor Akhir dihitung dari bobot Sumatif Lingkup Materi & Sumatif Akhir Semester.',
    marginX: 14,
    footerReserve: 16,
  });

  // --- HALAMAN RINCIAN PER KELAS ---
  data.classes.forEach((cls) => {
    doc.addPage('a4', 'landscape');
    const clsStartY = drawPdfReportHeader(doc, {
      schoolName: data.schoolName,
      title: `Rekapitulasi Nilai & Absensi — Kelas ${cls.className}`,
      subtitle: `Mata Pelajaran: Matematika  •  Semester ${data.semester}  •  TA ${data.academicYear}  •  Wali Kelas: ${cls.waliKelasName}`,
      metaLine: `KKTP: ${cls.kktpApproachLabel} (Ambang ${cls.kktpThreshold})  •  Bobot LM ${cls.weightLm}% / AS ${cls.weightAs}%  •  Rata² Sumatif: ${cls.avgScore}  •  Tuntas: ${cls.achievedCount}/${cls.studentCount} (${cls.achievedPct}%)  •  Hadir: ${cls.attendancePct}% (${cls.sessionCount} sesi)`,
      marginX: 14,
      topY: 12,
    });

    autoTable(doc, {
      startY: clsStartY,
      margin: { left: 14, right: 14, top: 14, bottom: 18 },
      showHead: 'everyPage',
      theme: 'grid',
      styles: {
        fontSize: cls.students.length > 34 ? 6.8 : 7.2,
        cellPadding: cls.students.length > 34 ? 1.6 : 1.9,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        overflow: 'linebreak',
        valign: 'middle',
      },
      headStyles: {
        fillColor: [16, 42, 92], // navy-900
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
      },
      head: [
        [
          'No',
          'Nama Murid',
          'Awal',
          'Formatif',
          'Sum. LM',
          'Sum. AS',
          'Akhir',
          'Capaian KKTP',
          'H',
          'S',
          'I',
          'A',
          '% Hadir',
          'Umpan Balik / Tindak Lanjut',
        ],
      ],
      body:
        cls.students.length === 0
          ? [['', 'Belum ada murid terdaftar pada kelas ini.', '', '', '', '', '', '', '', '', '', '', '', '']]
          : cls.students.map((st) => [
              String(st.absenNumber),
              st.studentName,
              st.awal ? String(st.awal) : '—',
              st.formatif ? String(st.formatif) : '—',
              String(st.sumatifLm),
              String(st.sumatifAs),
              String(st.finalScore),
              st.kktpLabel,
              String(st.hadir),
              String(st.sakit),
              String(st.izin),
              String(st.alpa),
              `${st.attendancePct}%`,
              st.teacherFeedback || st.followUp,
            ]),
      columnStyles: {
        0: { halign: 'center', cellWidth: 9 },
        1: { cellWidth: 42 },
        2: { halign: 'right', cellWidth: 12 },
        3: { halign: 'right', cellWidth: 14 },
        4: { halign: 'right', cellWidth: 14 },
        5: { halign: 'right', cellWidth: 14 },
        6: { halign: 'right', cellWidth: 13, fontStyle: 'bold' },
        7: { cellWidth: 32 },
        8: { halign: 'center', cellWidth: 9 },
        9: { halign: 'center', cellWidth: 9 },
        10: { halign: 'center', cellWidth: 9 },
        11: { halign: 'center', cellWidth: 9 },
        12: { halign: 'right', cellWidth: 14 },
        13: { cellWidth: 69 },
      },
    });

    drawPdfTeacherSignature(doc, {
      teacherName: data.teacherName,
      teacherNip: data.teacherNip,
      afterTableY: getLastAutoTableFinalY(doc, clsStartY + 60),
      leftNote: `Kehadiran Kelas ${cls.className}: H = ${cls.totalHadir}  •  S = ${cls.totalSakit}  •  I = ${cls.totalIzin}  •  A = ${cls.totalAlpa}`,
      marginX: 14,
      footerReserve: 16,
    });
  });

  // Footer on every page
  drawPdfPageFooters(doc, {
    appName: data.appName,
    schoolName: data.schoolName,
    marginX: 14,
  });

  const safeSem = sanitizeId(data.semester);
  const safeYear = sanitizeId(data.academicYear.replace('/', '-'));
  doc.save(`Rekap_Keseluruhan_PPA2025_${safeSem}_${safeYear}.pdf`);
}
