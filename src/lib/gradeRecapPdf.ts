import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  ClassStudent,
  FinalGrade,
  KktpApproach,
  KktpIntervalRanges,
} from '../types/lms';
import {
  evaluateKktpResult,
  generateCompetencyDescription,
  KKTP_APPROACH_META,
  normalizeAveragesForDisplay,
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

export interface ClassGradeRecapPdfOptions {
  className: string;
  students: ClassStudent[];
  finalGrades: FinalGrade[];
  kktpApproach: KktpApproach;
  kkm: number;
  intervalRanges: KktpIntervalRanges;
  semester: string;
  academicYear: string;
  appName?: string;
  schoolName?: string;
  teacherName?: string;
  teacherNip?: string;
  weightLm?: number;
  weightAs?: number;
}

export function exportClassGradeRecapPDF(options: ClassGradeRecapPdfOptions): void {
  const {
    className,
    students,
    finalGrades,
    kktpApproach,
    kkm,
    intervalRanges,
    semester,
    academicYear,
    appName = 'MathDesk',
    schoolName = DEFAULT_SCHOOL_NAME,
    teacherName = DEFAULT_MATH_TEACHER_NAME,
    teacherNip = '',
    weightLm,
    weightAs,
  } = options;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const orderedStudents = normalizeStudentsByName(students);
  const finalMap = new Map(finalGrades.map((fg) => [fg.studentUid, fg]));
  const approachLabel = KKTP_APPROACH_META[kktpApproach].label;

  const scores = orderedStudents.map((st) => finalMap.get(st.uid)?.finalScore ?? 0);
  const avgScore =
    scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0;
  const achievedCount = orderedStudents.filter(
    (st) => evaluateKktpResult(finalMap.get(st.uid)?.finalScore ?? 0, kktpApproach, kkm, intervalRanges).isAchieved
  ).length;
  const achievedPct = orderedStudents.length > 0 ? Math.round((achievedCount / orderedStudents.length) * 100) : 0;
  const highest = scores.length > 0 ? Math.max(...scores) : 0;
  const lowest = scores.length > 0 ? Math.min(...scores) : 0;

  const weightInfo =
    typeof weightLm === 'number' && typeof weightAs === 'number'
      ? `  •  Bobot Sumatif: LM ${weightLm}% / AS ${weightAs}%`
      : '';

  const startY = drawPdfReportHeader(doc, {
    schoolName,
    title: 'Rekapitulasi Nilai Siswa',
    subtitle: `Mata Pelajaran: Matematika  •  Kelas: ${className}  •  Semester ${semester}  •  TA ${academicYear}`,
    metaLine: `Pendekatan KKTP: ${approachLabel} (Ambang ${kkm})${weightInfo}  •  Rata-rata: ${avgScore}  •  Tuntas: ${achievedCount}/${orderedStudents.length} (${achievedPct}%)  •  Tertinggi: ${highest}  •  Terendah: ${lowest}`,
    marginX: 14,
    topY: 12,
  });

  const bodyRows =
    orderedStudents.length === 0
      ? [['', 'Belum ada siswa terdaftar di kelas ini.', '', '', '', '', '', '', '']]
      : orderedStudents.map((st) => {
          const fg = finalMap.get(st.uid);
          const norm = normalizeAveragesForDisplay(fg?.averages);
          const val = fg?.finalScore ?? 0;
          const tier = evaluateKktpResult(val, kktpApproach, kkm, intervalRanges);
          const desc = generateCompetencyDescription(
            fg?.averages,
            val,
            kkm,
            kktpApproach,
            intervalRanges
          );
          const notes = fg?.teacherFeedback ? `${desc}\nCatatan Guru: ${fg.teacherFeedback}` : desc;
          return [
            String(st.absenNumber),
            st.displayName,
            norm.awal ? String(norm.awal) : '—',
            norm.formatif ? String(norm.formatif) : '—',
            String(norm.pts),
            String(norm.pas),
            String(val),
            kktpApproach === 'deskripsi' ? tier.label : `${tier.label}\n(${tier.rangeLabel})`,
            notes,
          ];
        });

  if (orderedStudents.length > 0) {
    bodyRows.push([
      '',
      'RATA-RATA KELAS',
      '',
      '',
      '',
      '',
      String(avgScore),
      `${achievedCount}/${orderedStudents.length} tuntas (${achievedPct}%)`,
      `Nilai tertinggi: ${highest}  •  Nilai terendah: ${lowest}`,
    ]);
  }

  // Landscape A4 width = 297mm, margins 14mm each side -> usable width = 269mm
  autoTable(doc, {
    startY,
    margin: { left: 14, right: 14, top: 14, bottom: 18 },
    showHead: 'everyPage',
    theme: 'grid',
    styles: {
      fontSize: orderedStudents.length > 34 ? 7.2 : 7.8,
      cellPadding: orderedStudents.length > 34 ? 1.8 : 2.1,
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
      fontSize: 7.8,
    },
    head: [
      [
        'No',
        'Nama Siswa',
        'Awal',
        'Formatif',
        'Sum. LM',
        'Sum. AS',
        'Nilai\nAkhir',
        'Capaian KKTP',
        'Deskripsi Capaian / Catatan Guru (PPA 2025)',
      ],
    ],
    body: bodyRows,
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'left', cellWidth: 48 },
      2: { halign: 'center', cellWidth: 14 },
      3: { halign: 'center', cellWidth: 15 },
      4: { halign: 'center', cellWidth: 15 },
      5: { halign: 'center', cellWidth: 15 },
      6: { halign: 'center', cellWidth: 15, fontStyle: 'bold' },
      7: { halign: 'center', cellWidth: 36 },
      8: { halign: 'left', cellWidth: 101 },
    },
    didParseCell: (data) => {
      if (orderedStudents.length > 0 && data.section === 'body' && data.row.index === bodyRows.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [241, 245, 249];
      }
    },
  });

  drawPdfTeacherSignature(doc, {
    teacherName,
    teacherNip,
    afterTableY: getLastAutoTableFinalY(doc, startY + 60),
    leftNote:
      'Acuan: Panduan Pembelajaran dan Asesmen (PPA) Edisi Revisi 2025 — BSKAP Kemendikdasmen RI. Asesmen Awal & Formatif bersifat diagnostik/umpan balik dan tidak diberi bobot nilai rapor.',
    marginX: 14,
    footerReserve: 16,
  });

  drawPdfPageFooters(doc, { appName, schoolName, marginX: 14 });

  const safeClass = className.replace(/\s+/g, '_').replace(/[\\/?*[\]:]/g, '');
  const safeYear = academicYear.replace(/\//g, '-');
  doc.save(`Rekap_Nilai_${safeClass}_${semester}_${safeYear}.pdf`);
}
