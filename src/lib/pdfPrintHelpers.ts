import type jsPDF from 'jspdf';
import type { AcademicSettings, UserProfile } from '../types/lms';

export const DEFAULT_SCHOOL_NAME = 'SMA Negeri 2 Pujut';
export const DEFAULT_CITY = 'Pujut';
export const DEFAULT_MATH_TEACHER_NAME = 'Adi Stiawan, S.Si';

const MONTH_ID = [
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

export interface MathTeacherInfo {
  name: string;
  nip: string;
}

export function formatIndonesianDate(date: Date = new Date()): string {
  const day = date.getDate();
  const month = MONTH_ID[date.getMonth()] || '';
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

export function formatNipLabel(rawNip?: string): string {
  const trimmed = (rawNip || '').trim();
  if (!trimmed) return 'NIP. ..............................';
  if (/^nuptk[\s.:-]*/i.test(trimmed)) {
    const cleaned = trimmed.replace(/^nuptk[\s.:-]*/i, '').trim();
    return cleaned ? `NUPTK. ${cleaned}` : 'NIP. ..............................';
  }
  const cleaned = trimmed.replace(/^nip[\s.:-]*/i, '').trim();
  return cleaned ? `NIP. ${cleaned}` : 'NIP. ..............................';
}

export function resolveMathTeacherInfo(
  profile?: UserProfile | null,
  academicSettings?: AcademicSettings | null
): MathTeacherInfo {
  const adminName = profile?.role === 'admin' ? (profile.displayName || '').trim() : '';
  const adminNip = profile?.role === 'admin' ? (profile.identityNumber || '').trim() : '';
  const settingsName = (academicSettings?.teacherName || '').trim();
  const settingsNip = (academicSettings?.teacherNip || '').trim();

  return {
    name: adminName || settingsName || DEFAULT_MATH_TEACHER_NAME,
    nip: adminNip || settingsNip || '',
  };
}

export interface PdfReportHeaderOptions {
  schoolName?: string;
  title: string;
  subtitle: string;
  metaLine?: string;
  marginX?: number;
  topY?: number;
}

/**
 * Draws a formal centered A4 Indonesian school report header (kop ringkas + judul + garis pemisah)
 * and returns the Y coordinate (in mm) where body content/tables should begin.
 */
export function drawPdfReportHeader(
  doc: jsPDF,
  options: PdfReportHeaderOptions
): number {
  const {
    schoolName = DEFAULT_SCHOOL_NAME,
    title,
    subtitle,
    metaLine,
    marginX = 14,
    topY = 12,
  } = options;

  const pageWidth = doc.internal.pageSize.getWidth();
  const centerX = pageWidth / 2;

  // School name eyebrow
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(schoolName.toUpperCase(), centerX, topY, { align: 'center' });

  // Main document title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(16, 42, 92); // navy-900
  doc.text(title.toUpperCase(), centerX, topY + 6, { align: 'center' });

  // Subtitle (subject, class, semester/period)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(subtitle, centerX, topY + 11.2, { align: 'center' });

  // Formal double divider rule (navy + thin gold accent)
  const lineY = topY + 14;
  doc.setDrawColor(16, 42, 92);
  doc.setLineWidth(0.65);
  doc.line(marginX, lineY, pageWidth - marginX, lineY);
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.25);
  doc.line(marginX, lineY + 1, pageWidth - marginX, lineY + 1);

  if (metaLine && metaLine.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(metaLine, centerX, lineY + 5.6, { align: 'center' });
    return lineY + 9;
  }

  return lineY + 4.5;
}

export interface PdfTeacherSignatureOptions {
  teacherName: string;
  teacherNip?: string;
  city?: string;
  date?: Date;
  afterTableY: number;
  leftNote?: string;
  marginX?: number;
  footerReserve?: number;
}

/**
 * Draws a neatly aligned right-side Math teacher signature block below a table.
 * Automatically moves to a new A4 page if there is insufficient vertical space.
 */
export function drawPdfTeacherSignature(
  doc: jsPDF,
  options: PdfTeacherSignatureOptions
): number {
  const {
    teacherName,
    teacherNip = '',
    city = DEFAULT_CITY,
    date = new Date(),
    afterTableY,
    leftNote,
    marginX = 14,
    footerReserve = 16,
  } = options;

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const blockHeight = 35;
  let startY = afterTableY + 8;

  if (startY + blockHeight > pageHeight - footerReserve) {
    doc.addPage('a4', pageWidth > pageHeight ? 'landscape' : 'portrait');
    startY = 20;
  }

  if (leftNote && leftNote.trim()) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    const maxNoteWidth = Math.max(80, pageWidth - marginX * 2 - 78);
    const splitNote = doc.splitTextToSize(leftNote, maxNoteWidth);
    doc.text(splitNote, marginX, startY + 2);
  }

  const sigBoxWidth = 66;
  const sigX = pageWidth - marginX - sigBoxWidth;
  const dateText = `${city}, ${formatIndonesianDate(date)}`;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(dateText, sigX, startY);
  doc.text('Guru Mata Pelajaran Matematika,', sigX, startY + 4.8);

  const nameY = startY + 23.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(16, 42, 92);
  const safeName = (teacherName || DEFAULT_MATH_TEACHER_NAME).trim();
  doc.text(safeName, sigX, nameY);

  // Clean underline beneath teacher name
  const textWidth = doc.getTextWidth(safeName);
  doc.setDrawColor(16, 42, 92);
  doc.setLineWidth(0.3);
  doc.line(sigX, nameY + 0.8, sigX + Math.max(textWidth, 38), nameY + 0.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(formatNipLabel(teacherNip), sigX, nameY + 5);
  return nameY + 8;
}

export function drawPdfPageFooters(
  doc: jsPDF,
  options: { appName: string; schoolName?: string; marginX?: number }
): void {
  const { appName, schoolName = DEFAULT_SCHOOL_NAME, marginX = 14 } = options;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const year = new Date().getFullYear();
  const totalPages = doc.getNumberOfPages();

  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`© ${year} ${appName} • ${schoolName}`, marginX, pageHeight - 7.5);
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - marginX, pageHeight - 7.5, {
      align: 'right',
    });
  }
}

export function getLastAutoTableFinalY(doc: jsPDF, fallbackY = 120): number {
  return (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallbackY;
}
