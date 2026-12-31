import {
  DEFAULT_CITY,
  DEFAULT_SCHOOL_NAME,
  formatIndonesianDate,
} from '../lib/pdfPrintHelpers';

interface PrintHeaderBlockProps {
  schoolName?: string;
  title: string;
  subtitle: string;
  metaLine?: string;
}

export function PrintHeaderBlock({
  schoolName = DEFAULT_SCHOOL_NAME,
  title,
  subtitle,
  metaLine,
}: PrintHeaderBlockProps) {
  return (
    <div className="hidden print:block text-center mb-3">
      <p className="text-[10px] font-bold tracking-[0.14em] uppercase text-slate-600">
        {schoolName}
      </p>
      <h2 className="font-display text-base font-bold uppercase tracking-wide text-black mt-0.5">
        {title}
      </h2>
      <p className="text-[11px] text-slate-700 mt-0.5">{subtitle}</p>
      <div className="mt-2 border-t-2 border-b border-[#102a5c] h-[3px]" />
      {metaLine && (
        <p className="text-[10px] text-slate-600 mt-1.5">{metaLine}</p>
      )}
    </div>
  );
}

interface PrintSignatureBlockProps {
  teacherName: string;
  teacherNip?: string;
  city?: string;
  leftNote?: string;
}

export function PrintSignatureBlock({
  teacherName,
  teacherNip = '',
  city = DEFAULT_CITY,
  leftNote,
}: PrintSignatureBlockProps) {
  const dateText = `${city}, ${formatIndonesianDate()}`;

  return (
    <div className="hidden print:flex justify-between items-start gap-8 mt-5 px-1 break-inside-avoid">
      <div className="max-w-md pt-1">
        {leftNote && (
          <p className="text-[9.5px] italic text-slate-600 leading-relaxed">
            {leftNote}
          </p>
        )}
      </div>

      <div className="w-[240px] shrink-0 text-[11px] text-black leading-snug">
        <p>{dateText}</p>
        <p className="mt-0.5">Guru Mata Pelajaran Matematika,</p>
        <div className="h-14" />
        <p className="font-bold underline decoration-[#102a5c] underline-offset-2 text-black">
          {teacherName}
        </p>
        {teacherNip && teacherNip.trim() !== '' && (
          <p className="text-[10px] text-slate-700 mt-0.5">
            NIP. {teacherNip.trim()}
          </p>
        )}
      </div>
    </div>
  );
}
