import { ChevronDown, Sparkles } from 'lucide-react';
import { useState } from 'react';
import {
  DEEP_LEARNING_PRINCIPLES,
  getKktpTiers,
  KKTP_APPROACH_META,
  PPA_2025_DEFAULT_THRESHOLD,
  PPA_ASSESSMENT_SPEC_BY_CATEGORY,
  PPA_CATEGORY_ORDER,
  PPA_GRADE_CATEGORY_META,
} from '../lib/grading';
import type { KktpApproach, KktpIntervalRanges } from '../types/lms';

interface Ppa2025ReferencePanelProps {
  threshold?: number;
  approach?: KktpApproach;
  intervalRanges?: Partial<KktpIntervalRanges> | null;
  criteria?: string[];
  defaultOpen?: boolean;
}

export function Ppa2025ReferencePanel({
  threshold = PPA_2025_DEFAULT_THRESHOLD,
  approach = 'interval',
  intervalRanges,
  criteria = [],
  defaultOpen = false,
}: Ppa2025ReferencePanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const tiers = getKktpTiers(approach, threshold, intervalRanges);
  const meta = KKTP_APPROACH_META[approach];

  return (
    <section className="no-print glass-panel rounded-xl overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/40 dark:hover:bg-slate-800/35 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-amber-500/12 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              Acuan Penilaian: PPA Edisi Revisi 2025 (BSKAP Kemendikdasmen RI)
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Pendekatan KKTP Aktif: <strong className="text-slate-700 dark:text-slate-200">{meta.label}</strong> · Asesmen Awal, Formatif, Sumatif LM &amp; Sumatif AS
            </p>
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="px-5 pb-5 pt-2 border-t border-slate-300/45 dark:border-slate-700/45 space-y-4">
          {/* Active KKTP Approach Tiers */}
          <div
            className={`grid grid-cols-1 gap-3 ${
              tiers.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-4'
            }`}
          >
            {tiers.map((item) => (
              <div
                key={item.id}
                className={`p-3.5 rounded-lg border space-y-1.5 ${item.softBgClass}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold ${item.textClass}`}>
                    {item.label}
                  </span>
                  <span className="text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                    {item.rangeLabel}
                  </span>
                </div>
                <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  {approach === 'deskripsi' ? item.statusLabel : `Tahap: ${item.learningStage} · ${item.statusLabel}`}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.followUp}
                </p>
              </div>
            ))}
          </div>

          {approach === 'deskripsi' && criteria.length > 0 && (
            <div className="p-3.5 rounded-lg glass-subtle border border-slate-300/45 dark:border-slate-700/45 space-y-1.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Daftar Kriteria Ketuntasan Tujuan Pembelajaran (Aktif)
              </p>
              <ul className="list-disc list-inside text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                {criteria.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ul>
            </div>
          )}

          {/* 3 Pendekatan Resmi Ringkas */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(['interval', 'rubrik', 'deskripsi'] as KktpApproach[]).map((key) => {
              const info = KKTP_APPROACH_META[key];
              const active = key === approach;
              return (
                <div
                  key={key}
                  className={`p-3 rounded-lg border ${
                    active
                      ? 'bg-amber-500/10 dark:bg-amber-400/15 border-amber-500/50 dark:border-amber-400/50'
                      : 'glass-subtle border-slate-300/45 dark:border-slate-700/45'
                  }`}
                >
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {info.label}
                    {active && (
                      <span className="ml-1.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        (Aktif)
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {info.description}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {DEEP_LEARNING_PRINCIPLES.map((p) => (
              <div
                key={p.label}
                className="p-3 glass-subtle border border-slate-300/45 dark:border-slate-700/45 rounded-lg"
              >
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {p.label}{' '}
                  <span className="font-normal text-slate-500 dark:text-slate-400">
                    ({p.english})
                  </span>
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  {p.desc}
                </p>
              </div>
            ))}
          </div>

          {/* Acuan Teknik & Instrumen per Jenis Asesmen */}
          <div className="overflow-x-auto border border-slate-300/45 dark:border-slate-700/45 rounded-lg">
            <table className="w-full text-[11px] text-left">
              <thead>
                <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-slate-600 dark:text-slate-300 font-semibold">
                  <th className="py-2 px-3 min-w-[160px]">Jenis Asesmen</th>
                  <th className="py-2 px-3 min-w-[190px]">Teknik Asesmen (PPA 2025)</th>
                  <th className="py-2 px-3 min-w-[200px]">Instrumen Asesmen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/40 dark:divide-slate-700/40">
                {PPA_CATEGORY_ORDER.map((cat) => {
                  const spec = PPA_ASSESSMENT_SPEC_BY_CATEGORY[cat];
                  return (
                    <tr key={cat} className="align-top">
                      <td className="py-2 px-3">
                        <p className="font-semibold text-slate-800 dark:text-slate-100">
                          {PPA_GRADE_CATEGORY_META[cat].label}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          {spec.functionTag}
                        </p>
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                        {spec.techniques.join(', ')}
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                        {spec.instruments.join(', ')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            <strong className="text-slate-700 dark:text-slate-200">Asesmen Awal &amp; Formatif (Proses)</strong> digunakan untuk pemetaan kesiapan dan umpan balik perbaikan pembelajaran sehingga <strong className="text-slate-700 dark:text-slate-200">tidak diberi bobot</strong> dalam nilai akhir rapor. Nilai akhir dihitung dari bobot <strong className="text-slate-700 dark:text-slate-200">Sumatif Lingkup Materi</strong> dan <strong className="text-slate-700 dark:text-slate-200">Sumatif Akhir Semester</strong> (opsional jika data sumatif lingkup materi sudah memadai).
          </p>
        </div>
      )}
    </section>
  );
}
