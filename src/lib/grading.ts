import type {
  GradeCategory,
  GradeWeights,
  KktpApproach,
  KktpIntervalRanges,
  StoredGradeCategory,
} from '../types/lms';

export type KktpTierId =
  | 'perlu_bimbingan'
  | 'berkembang'
  | 'tuntas'
  | 'mahir'
  | 'belum_tercapai'
  | 'tercapai';

export type AssessmentNature = 'Formatif Awal' | 'Formatif' | 'Sumatif';
export type DeepLearningStage = 'Awal Memahami' | 'Memahami' | 'Mengaplikasi' | 'Merefleksi';

export interface GradeCategoryMeta {
  id: GradeCategory;
  shortLabel: string;
  label: string;
  nature: AssessmentNature;
  isWeighted: boolean;
  deepLearningFocus: string;
  description: string;
}

/**
 * 4 Jenis Asesmen resmi menurut Panduan Pembelajaran dan Asesmen (PPA)
 * Edisi Revisi Tahun 2025 (BSKAP Kemendikdasmen RI).
 */
export const PPA_GRADE_CATEGORY_META: Record<GradeCategory, GradeCategoryMeta> = {
  awal: {
    id: 'awal',
    shortLabel: 'Asesmen Awal',
    label: 'Asesmen Awal (Formatif Awal)',
    nature: 'Formatif Awal',
    isWeighted: false,
    deepLearningFocus: 'Diagnostik & Kesiapan Belajar',
    description:
      'Memetakan kesiapan, pengetahuan awal, dan kebutuhan belajar murid sebelum materi baru (tidak masuk bobot nilai akhir).',
  },
  formatif: {
    id: 'formatif',
    shortLabel: 'Formatif',
    label: 'Asesmen Formatif (Proses)',
    nature: 'Formatif',
    isWeighted: false,
    deepLearningFocus: 'Memahami & Merefleksi',
    description:
      'Umpan balik berkelanjutan selama proses belajar untuk memperbaiki pembelajaran (tidak masuk bobot nilai akhir).',
  },
  pts: {
    id: 'pts',
    shortLabel: 'Sumatif LM',
    label: 'Sumatif Lingkup Materi',
    nature: 'Sumatif',
    isWeighted: true,
    deepLearningFocus: 'Mengaplikasi',
    description:
      'Pengukuran ketercapaian tujuan pembelajaran setelah satu atau beberapa lingkup materi selesai.',
  },
  pas: {
    id: 'pas',
    shortLabel: 'Sumatif AS',
    label: 'Sumatif Akhir Semester',
    nature: 'Sumatif',
    isWeighted: true,
    deepLearningFocus: 'Mengaplikasi & Merefleksi',
    description:
      'Pengukuran ketercapaian seluruh tujuan pembelajaran pada akhir semester sebagai dasar nilai rapor.',
  },
};

export const PPA_CATEGORY_ORDER: GradeCategory[] = ['awal', 'formatif', 'pts', 'pas'];

export interface PpaAssessmentCategorySpec {
  functionTag: string;
  hint: string;
  techniques: readonly string[];
  instruments: readonly string[];
}

/**
 * Pemetaan Teknik dan Instrumen Asesmen yang sesuai dengan masing-masing
 * Jenis Asesmen berdasarkan Panduan Pembelajaran dan Asesmen (PPA)
 * Edisi Revisi Tahun 2025 (BSKAP Kemendikdasmen RI).
 */
export const PPA_ASSESSMENT_SPEC_BY_CATEGORY: Record<GradeCategory, PpaAssessmentCategorySpec> = {
  awal: {
    functionTag: 'Diagnostik Kesiapan Belajar',
    hint: 'Memetakan pengetahuan prasyarat, minat, dan kesiapan murid sebelum materi baru (tidak masuk nilai rapor).',
    techniques: [
      'Observasi',
      'Tanya Jawab / Diskusi Singkat',
      'Kuis Cepat / Tes Diagnostik',
      'Tes Tertulis Sederhana',
      'Angket Kesiapan & Minat',
    ],
    instruments: [
      'Soal Tes Diagnostik Sederhana',
      'Lembar Ceklis Kesiapan',
      'Catatan Anekdotal',
      'Lembar Pemetaan Awal',
      'Kuesioner Minat & Gaya Belajar',
    ],
  },
  formatif: {
    functionTag: 'Assessment for & as Learning',
    hint: 'Umpan balik selama proses belajar untuk perbaikan pembelajaran & refleksi murid (tidak masuk nilai rapor).',
    techniques: [
      'Observasi',
      'Performa / Kinerja',
      'Asesmen Diri (Self-Assessment)',
      'Asesmen Antarteman (Peer Assessment)',
      'Refleksi Tertulis',
      'Diskusi & Tanya Jawab',
      'Penugasan Latihan',
      'Portofolio',
    ],
    instruments: [
      'Catatan Anekdotal',
      'Lembar Ceklis Observasi',
      'Rubrik Penilaian',
      'Grafik Perkembangan',
      'Exit Ticket / Jurnal Refleksi',
      'Formulir Penilaian Diri / Antarteman',
      'Lembar Kerja Peserta Didik (LKPD)',
    ],
  },
  pts: {
    functionTag: 'Assessment of Learning (Lingkup Materi)',
    hint: 'Mengukur ketercapaian tujuan pembelajaran setelah satu atau beberapa lingkup materi selesai.',
    techniques: [
      'Tes Tertulis',
      'Tes Lisan',
      'Praktik / Demonstrasi',
      'Produk',
      'Projek',
      'Portofolio',
    ],
    instruments: [
      'Soal Pilihan Ganda & Uraian',
      'Rubrik Penilaian',
      'Pedoman Penskoran & Kunci Jawaban',
      'Lembar Ceklis Unjuk Kerja',
      'Kisi-Kisi & Soal Tes Lisan',
      'Lembar Penilaian Produk / Projek',
    ],
  },
  pas: {
    functionTag: 'Assessment of Learning (Opsional)',
    hint: 'Opsional — dilaksanakan bila diperlukan konfirmasi tambahan atas ketercapaian kompetensi di akhir semester.',
    techniques: [
      'Tes Tertulis',
      'Tes Lisan',
      'Produk',
      'Projek',
      'Portofolio',
      'Praktik / Demonstrasi',
    ],
    instruments: [
      'Naskah Soal Pilihan Ganda & Uraian',
      'Pedoman Penskoran & Kunci Jawaban',
      'Kisi-Kisi Sumatif Akhir Semester',
      'Rubrik Penilaian Komprehensif',
      'Lembar Penilaian Produk / Projek',
    ],
  },
};

export const PPA_ASSESSMENT_TECHNIQUES = Array.from(
  new Set(Object.values(PPA_ASSESSMENT_SPEC_BY_CATEGORY).flatMap((s) => s.techniques))
);

export const PPA_ASSESSMENT_INSTRUMENTS = Array.from(
  new Set(Object.values(PPA_ASSESSMENT_SPEC_BY_CATEGORY).flatMap((s) => s.instruments))
);

/**
 * Preset bawaan Interval Nilai resmi sesuai permintaan:
 * 0–40 | 41–65 | 66–85 | 86–100 (ambang ketuntasan KKTP = 66)
 */
export const PPA_2025_DEFAULT_INTERVAL_RANGES: KktpIntervalRanges = {
  tier1Max: 40,
  tier2Max: 65,
  tier3Max: 85,
};

export const PPA_2025_DEFAULT_THRESHOLD = 66;

/**
 * Bobot default Sumatif PPA Edisi Revisi 2025:
 * Asesmen Awal dan Formatif tidak diberi bobot nilai akhir rapor.
 */
export const PPA_2025_DEFAULT_WEIGHTS: GradeWeights = {
  tugas: 0,
  kuis: 0,
  pts: 60,
  pas: 40,
};

export const DEEP_LEARNING_PRINCIPLES = [
  {
    label: 'Berkesadaran',
    english: 'Mindful',
    desc: 'Fokus dan reflektif terhadap tujuan belajar',
  },
  {
    label: 'Bermakna',
    english: 'Meaningful',
    desc: 'Terhubung dengan konteks kehidupan nyata',
  },
  {
    label: 'Menggembirakan',
    english: 'Joyful',
    desc: 'Suasana belajar aman, antusias, dan suportif',
  },
] as const;

export const KKTP_APPROACH_META: Record<
  KktpApproach,
  { id: KktpApproach; label: string; shortLabel: string; description: string }
> = {
  interval: {
    id: 'interval',
    label: 'Interval Nilai',
    shortLabel: 'Interval',
    description:
      'Mengelompokkan nilai ke dalam 4 rentang (bawaan: 0–40 / 41–65 / 66–85 / 86–100 atau sesuai KKTP sekolah).',
  },
  rubrik: {
    id: 'rubrik',
    label: 'Rubrik 4 Tingkat',
    shortLabel: 'Rubrik',
    description:
      'Menentukan ketercapaian dengan 4 tingkat resmi: Baru Berkembang, Layak, Cakap, dan Mahir.',
  },
  deskripsi: {
    id: 'deskripsi',
    label: 'Deskripsi Kriteria',
    shortLabel: 'Deskripsi',
    description:
      'Menentukan status biner ketercapaian tujuan pembelajaran: Belum Tercapai atau Tercapai.',
  },
};

export const RUBRIK_REPRESENTATIVE_SCORES = {
  perlu_bimbingan: 30,
  berkembang: 55,
  tuntas: 76,
  mahir: 93,
} as const;

export interface KktpInterval {
  id: KktpTierId;
  predicate: 'A' | 'B' | 'C' | 'D';
  min: number;
  max: number;
  rangeLabel: string;
  label: string;
  shortLabel: string;
  statusLabel: string;
  isAchieved: boolean;
  learningStage: DeepLearningStage;
  followUp: string;
  textClass: string;
  barClass: string;
  softBgClass: string;
  representativeScore: number;
}

/**
 * Memetakan kategori lama ('tugas', 'kuis', 'ujianOnline') ke 4 kategori PPA 2025.
 */
export function normalizeGradeCategory(cat: StoredGradeCategory | string): GradeCategory {
  if (cat === 'awal') return 'awal';
  if (cat === 'formatif' || cat === 'tugas' || cat === 'kuis' || cat === 'ujianOnline') {
    return 'formatif';
  }
  if (cat === 'pts') return 'pts';
  if (cat === 'pas') return 'pas';
  return 'formatif';
}

export function getStoredCategoryLabel(cat: StoredGradeCategory | string): string {
  if (cat === 'tugas') return 'Asesmen Formatif (Tugas)';
  if (cat === 'kuis') return 'Asesmen Formatif (UH)';
  if (cat === 'ujianOnline') return 'Asesmen Formatif (Ujian Online)';
  return PPA_GRADE_CATEGORY_META[normalizeGradeCategory(cat)].label;
}

export function isSummativeCategory(cat: StoredGradeCategory | string): boolean {
  const norm = normalizeGradeCategory(cat);
  return norm === 'pts' || norm === 'pas';
}

/**
 * Memastikan rentang interval KKTP selalu valid, tidak tumpang tindih, dan menutup 0–100.
 */
export function sanitizeIntervalRanges(
  ranges?: Partial<KktpIntervalRanges> | null,
  fallbackThreshold?: number
): KktpIntervalRanges {
  if (
    ranges &&
    Number.isFinite(Number(ranges.tier1Max)) &&
    Number.isFinite(Number(ranges.tier2Max)) &&
    Number.isFinite(Number(ranges.tier3Max))
  ) {
    const t1 = Math.min(96, Math.max(0, Math.round(Number(ranges.tier1Max))));
    const t2 = Math.min(97, Math.max(t1 + 1, Math.round(Number(ranges.tier2Max))));
    const t3 = Math.min(99, Math.max(t2 + 1, Math.round(Number(ranges.tier3Max))));
    return { tier1Max: t1, tier2Max: t2, tier3Max: t3 };
  }

  // Jika hanya ada nilai ambang kkm dari data lama
  if (fallbackThreshold !== undefined && Number.isFinite(Number(fallbackThreshold))) {
    const T = Math.min(98, Math.max(2, Math.round(Number(fallbackThreshold))));
    if (T === 66) return { ...PPA_2025_DEFAULT_INTERVAL_RANGES };
    if (T === 61) return { tier1Max: 40, tier2Max: 60, tier3Max: 80 };
    if (T === 75) return { tier1Max: 40, tier2Max: 74, tier3Max: 85 };
    const t1 = Math.min(40, Math.max(0, T - 2));
    const t2 = Math.max(t1 + 1, T - 1);
    const t3 = Math.min(99, Math.max(t2 + 1, T <= 66 ? 85 : Math.min(99, T + 10)));
    return { tier1Max: t1, tier2Max: t2, tier3Max: t3 };
  }

  return { ...PPA_2025_DEFAULT_INTERVAL_RANGES };
}

/**
 * Mengembalikan daftar tingkat KKTP sesuai pendekatan resmi PPA 2025:
 * - 'interval': 4 interval nilai (bawaan 0–40 / 41–65 / 66–85 / 86–100)
 * - 'rubrik': 4 tingkat rubrik (Baru Berkembang, Layak, Cakap, Mahir)
 * - 'deskripsi': 2 status kriteria (Belum Tercapai, Tercapai)
 */
export function getKktpTiers(
  approach: KktpApproach = 'interval',
  tuntasThreshold = PPA_2025_DEFAULT_THRESHOLD,
  intervalRanges?: Partial<KktpIntervalRanges> | null
): KktpInterval[] {
  const r = sanitizeIntervalRanges(intervalRanges, tuntasThreshold);
  const t2Start = r.tier1Max + 1;
  const t3Start = r.tier2Max + 1;
  const t4Start = r.tier3Max + 1;

  if (approach === 'deskripsi') {
    return [
      {
        id: 'belum_tercapai',
        predicate: 'D',
        min: 0,
        max: r.tier2Max,
        rangeLabel: `0–${r.tier2Max}`,
        label: 'Belum Tercapai',
        shortLabel: 'Belum Tercapai',
        statusLabel: 'Belum Tercapai',
        isAchieved: false,
        learningStage: 'Memahami',
        followUp: 'Perlu bimbingan dan remedial pada kriteria yang belum tercapai.',
        textClass: 'text-amber-700 dark:text-amber-400',
        barClass: 'bg-amber-500',
        softBgClass:
          'bg-amber-50/75 dark:bg-amber-950/45 border-amber-200/80 dark:border-amber-800/70',
        representativeScore: Math.max(0, Math.min(r.tier2Max, 55)),
      },
      {
        id: 'tercapai',
        predicate: 'B',
        min: t3Start,
        max: 100,
        rangeLabel: `${t3Start}–100`,
        label: 'Tercapai',
        shortLabel: 'Tercapai',
        statusLabel: 'Tercapai',
        isAchieved: true,
        learningStage: 'Mengaplikasi',
        followUp: 'Tujuan pembelajaran tercapai; dapat melanjutkan materi atau pengayaan.',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        barClass: 'bg-emerald-600',
        softBgClass:
          'bg-emerald-50/75 dark:bg-emerald-950/45 border-emerald-200/80 dark:border-emerald-800/70',
        representativeScore: Math.min(100, Math.max(t3Start, 82)),
      },
    ];
  }

  if (approach === 'rubrik') {
    return [
      {
        id: 'perlu_bimbingan',
        predicate: 'D',
        min: 0,
        max: r.tier1Max,
        rangeLabel: `0–${r.tier1Max}`,
        label: 'Baru Berkembang',
        shortLabel: 'Baru Berkembang',
        statusLabel: 'Belum Tercapai',
        isAchieved: false,
        learningStage: 'Awal Memahami',
        followUp: 'Pendampingan intensif & penguatan konsep dasar secara bertahap.',
        textClass: 'text-red-700 dark:text-red-400',
        barClass: 'bg-red-600',
        softBgClass:
          'bg-red-50/75 dark:bg-red-950/45 border-red-200/80 dark:border-red-800/70',
        representativeScore: Math.round(r.tier1Max * 0.75) || 30,
      },
      {
        id: 'berkembang',
        predicate: 'C',
        min: t2Start,
        max: r.tier2Max,
        rangeLabel: `${t2Start}–${r.tier2Max}`,
        label: 'Layak',
        shortLabel: 'Layak',
        statusLabel: 'Belum Tercapai',
        isAchieved: false,
        learningStage: 'Memahami',
        followUp: 'Bimbingan terarah pada indikator yang masih kurang dikuasai.',
        textClass: 'text-amber-700 dark:text-amber-400',
        barClass: 'bg-amber-500',
        softBgClass:
          'bg-amber-50/75 dark:bg-amber-950/45 border-amber-200/80 dark:border-amber-800/70',
        representativeScore: Math.round((t2Start + r.tier2Max) / 2),
      },
      {
        id: 'tuntas',
        predicate: 'B',
        min: t3Start,
        max: r.tier3Max,
        rangeLabel: `${t3Start}–${r.tier3Max}`,
        label: 'Cakap',
        shortLabel: 'Cakap',
        statusLabel: 'Tercapai',
        isAchieved: true,
        learningStage: 'Mengaplikasi',
        followUp: 'Tujuan pembelajaran tercapai secara baik; lanjut ke materi berikutnya.',
        textClass: 'text-blue-700 dark:text-blue-400',
        barClass: 'bg-blue-600',
        softBgClass:
          'bg-blue-50/75 dark:bg-blue-950/45 border-blue-200/80 dark:border-blue-800/70',
        representativeScore: Math.round((t3Start + r.tier3Max) / 2),
      },
      {
        id: 'mahir',
        predicate: 'A',
        min: t4Start,
        max: 100,
        rangeLabel: `${t4Start}–100`,
        label: 'Mahir',
        shortLabel: 'Mahir',
        statusLabel: 'Melampaui',
        isAchieved: true,
        learningStage: 'Merefleksi',
        followUp: 'Pengayaan, tutor sebaya, atau tantangan pemecahan masalah kompleks.',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        barClass: 'bg-emerald-600',
        softBgClass:
          'bg-emerald-50/75 dark:bg-emerald-950/45 border-emerald-200/80 dark:border-emerald-800/70',
        representativeScore: Math.round((t4Start + 100) / 2),
      },
    ];
  }

  // Default: Pendekatan Interval Nilai
  return [
    {
      id: 'perlu_bimbingan',
      predicate: 'D',
      min: 0,
      max: r.tier1Max,
      rangeLabel: `0–${r.tier1Max}`,
      label: 'Perlu Bimbingan',
      shortLabel: 'Perlu Bimbingan',
      statusLabel: 'Belum Mencapai',
      isAchieved: false,
      learningStage: 'Awal Memahami',
      followUp: 'Remedial di seluruh bagian dengan pendampingan khusus.',
      textClass: 'text-red-700 dark:text-red-400',
      barClass: 'bg-red-600',
      softBgClass:
        'bg-red-50/75 dark:bg-red-950/45 border-red-200/80 dark:border-red-800/70',
      representativeScore: Math.round(r.tier1Max * 0.75) || 30,
    },
    {
      id: 'berkembang',
      predicate: 'C',
      min: t2Start,
      max: r.tier2Max,
      rangeLabel: `${t2Start}–${r.tier2Max}`,
      label: 'Berkembang',
      shortLabel: 'Berkembang',
      statusLabel: 'Belum Mencapai',
      isAchieved: false,
      learningStage: 'Memahami',
      followUp: 'Remedial di bagian yang diperlukan.',
      textClass: 'text-amber-700 dark:text-amber-400',
      barClass: 'bg-amber-500',
      softBgClass:
        'bg-amber-50/75 dark:bg-amber-950/45 border-amber-200/80 dark:border-amber-800/70',
      representativeScore: Math.round((t2Start + r.tier2Max) / 2),
    },
    {
      id: 'tuntas',
      predicate: 'B',
      min: t3Start,
      max: r.tier3Max,
      rangeLabel: `${t3Start}–${r.tier3Max}`,
      label: 'Tuntas',
      shortLabel: 'Tuntas',
      statusLabel: 'Sudah Mencapai',
      isAchieved: true,
      learningStage: 'Mengaplikasi',
      followUp: 'Tidak perlu remedial; dapat lanjut ke tujuan pembelajaran berikutnya.',
      textClass: 'text-blue-700 dark:text-blue-400',
      barClass: 'bg-blue-600',
      softBgClass:
        'bg-blue-50/75 dark:bg-blue-950/45 border-blue-200/80 dark:border-blue-800/70',
      representativeScore: Math.round((t3Start + r.tier3Max) / 2),
    },
    {
      id: 'mahir',
      predicate: 'A',
      min: t4Start,
      max: 100,
      rangeLabel: `${t4Start}–100`,
      label: 'Mahir',
      shortLabel: 'Mahir',
      statusLabel: 'Melampaui KKTP',
      isAchieved: true,
      learningStage: 'Merefleksi',
      followUp: 'Diberikan pengayaan atau tantangan lebih.',
      textClass: 'text-emerald-700 dark:text-emerald-400',
      barClass: 'bg-emerald-600',
      softBgClass:
        'bg-emerald-50/75 dark:bg-emerald-950/45 border-emerald-200/80 dark:border-emerald-800/70',
      representativeScore: Math.round((t4Start + 100) / 2),
    },
  ];
}

/**
 * Helper kompatibilitas balik untuk pemanggilan interval tanpa argumen pendekatan.
 */
export function getKktpIntervals(
  tuntasThreshold = PPA_2025_DEFAULT_THRESHOLD,
  intervalRanges?: Partial<KktpIntervalRanges> | null
): KktpInterval[] {
  return getKktpTiers('interval', tuntasThreshold, intervalRanges);
}

export function evaluateKktpResult(
  score: number,
  approach: KktpApproach = 'interval',
  tuntasThreshold = PPA_2025_DEFAULT_THRESHOLD,
  intervalRanges?: Partial<KktpIntervalRanges> | null,
  criteriaAchieved?: boolean
): KktpInterval {
  const safeScore = Number.isFinite(score) ? Math.min(100, Math.max(0, score)) : 0;
  const rounded = Math.round(safeScore);
  const tiers = getKktpTiers(approach, tuntasThreshold, intervalRanges);

  if (approach === 'deskripsi') {
    if (typeof criteriaAchieved === 'boolean') {
      return criteriaAchieved ? tiers[1] : tiers[0];
    }
    return rounded >= tiers[1].min ? tiers[1] : tiers[0];
  }

  if (rounded >= tiers[3].min) return tiers[3];
  if (rounded >= tiers[2].min) return tiers[2];
  if (rounded >= tiers[1].min) return tiers[1];
  return tiers[0];
}

export function evaluateKktp(
  score: number,
  tuntasThreshold = PPA_2025_DEFAULT_THRESHOLD,
  intervalRanges?: Partial<KktpIntervalRanges> | null
): KktpInterval {
  return evaluateKktpResult(score, 'interval', tuntasThreshold, intervalRanges);
}

/**
 * Menghitung rata-rata gabungan 4 kategori PPA 2025 dari record averages (mendukung data lama).
 */
export function normalizeAveragesForDisplay(
  averages?: Partial<Record<StoredGradeCategory, number>>
): Record<GradeCategory, number> {
  const awal = Number(averages?.awal ?? 0);
  const directFormatif = Number(averages?.formatif ?? 0);
  const legacyParts = [Number(averages?.tugas ?? 0), Number(averages?.kuis ?? 0), Number(averages?.ujianOnline ?? 0)].filter(
    (v) => v > 0
  );
  const formatif =
    directFormatif > 0
      ? directFormatif
      : legacyParts.length > 0
      ? Math.round((legacyParts.reduce((a, b) => a + b, 0) / legacyParts.length) * 100) / 100
      : 0;
  const pts = Number(averages?.pts ?? 0);
  const pas = Number(averages?.pas ?? 0);
  return { awal, formatif, pts, pas };
}

/**
 * Menghitung Nilai Akhir Sumatif sesuai PPA Edisi Revisi 2025:
 * Hanya Sumatif Lingkup Materi (pts) dan Sumatif Akhir Semester (pas) yang diberi bobot nilai rapor.
 * Asesmen Awal dan Asesmen Formatif (Proses) berfungsi sebagai diagnostik & umpan balik.
 */
export function computeWeightedFinalScore(
  averages: Partial<Record<StoredGradeCategory, number>>,
  weights: Partial<GradeWeights>,
  kktpThreshold = PPA_2025_DEFAULT_THRESHOLD,
  approach: KktpApproach = 'interval',
  intervalRanges?: Partial<KktpIntervalRanges> | null
): { finalScore: number; predicate: 'A' | 'B' | 'C' | 'D'; kktp: KktpInterval } {
  const wPts = Number(weights.pts) || 0;
  const wPas = Number(weights.pas) || 0;
  const totalSumatifWeight = wPts + wPas;

  const avgPts = Number(averages.pts ?? 0);
  const avgPas = Number(averages.pas ?? 0);

  if (totalSumatifWeight <= 0) {
    const kktp = evaluateKktpResult(0, approach, kktpThreshold, intervalRanges);
    return { finalScore: 0, predicate: kktp.predicate, kktp };
  }

  const weightedSum = avgPts * wPts + avgPas * wPas;
  const finalScore = Math.round((weightedSum / totalSumatifWeight) * 100) / 100;
  const kktp = evaluateKktpResult(finalScore, approach, kktpThreshold, intervalRanges);

  return { finalScore, predicate: kktp.predicate, kktp };
}

/**
 * Menyusun deskripsi capaian kompetensi berbasis PPA Edisi Revisi 2025
 * yang menyesuaikan pendekatan KKTP aktif (Interval / Rubrik / Deskripsi Kriteria).
 */
export function generateCompetencyDescription(
  averages: Partial<Record<StoredGradeCategory, number>> | undefined,
  finalScore: number,
  tuntasThreshold = PPA_2025_DEFAULT_THRESHOLD,
  approach: KktpApproach = 'interval',
  intervalRanges?: Partial<KktpIntervalRanges> | null
): string {
  const norm = normalizeAveragesForDisplay(averages);
  const kktp = evaluateKktpResult(finalScore, approach, tuntasThreshold, intervalRanges);

  const hasAny = norm.awal > 0 || norm.formatif > 0 || norm.pts > 0 || norm.pas > 0;
  if (!hasAny) {
    return 'Belum ada data asesmen yang tercatat untuk menyusun deskripsi capaian.';
  }

  const summativeEntries = [
    { label: 'Sumatif Lingkup Materi', val: norm.pts },
    { label: 'Sumatif Akhir Semester', val: norm.pas },
  ].filter((e) => e.val > 0);

  const approachPrefix =
    approach === 'rubrik'
      ? `Tingkat rubrik: ${kktp.label}`
      : approach === 'deskripsi'
      ? `Status kriteria: ${kktp.label}`
      : `Interval KKTP: ${kktp.label} (${kktp.rangeLabel})`;

  let base = '';
  if (approach === 'deskripsi') {
    base = kktp.isAchieved
      ? `Mencapai tujuan pembelajaran berdasarkan kriteria ketuntasan (${approachPrefix}, skor ${finalScore}).`
      : `Belum mencapai seluruh kriteria tujuan pembelajaran (${approachPrefix}, skor ${finalScore}).`;
  } else {
    base = kktp.isAchieved
      ? `Menunjukkan capaian ${kktp.label} pada tahap ${kktp.learningStage} (${approachPrefix}, skor ${finalScore}).`
      : `Berada pada capaian ${kktp.label} pada tahap ${kktp.learningStage} (${approachPrefix}, skor ${finalScore}).`;
  }

  let detail = '';
  if (summativeEntries.length === 2 && Math.abs(summativeEntries[0].val - summativeEntries[1].val) >= 3) {
    const sorted = [...summativeEntries].sort((a, b) => b.val - a.val);
    detail = ` Kekuatan utama pada ${sorted[0].label} (${sorted[0].val}), perlu penguatan pada ${sorted[1].label} (${sorted[1].val}).`;
  } else if (summativeEntries.length >= 1) {
    const sorted = [...summativeEntries].sort((a, b) => b.val - a.val);
    detail = ` Capaian sumatif tercatat pada ${sorted[0].label} (${sorted[0].val}).`;
  } else if (norm.formatif > 0 || norm.awal > 0) {
    detail = ' Saat ini baru tercatat asesmen diagnostik/formatif sebagai umpan balik proses belajar.';
  }

  return `${base}${detail} Tindak lanjut: ${kktp.followUp}`;
}
