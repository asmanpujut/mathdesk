import { CalendarCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AttendanceSession, Classroom, SemesterType } from '../types/lms';

interface MonthlyAttendanceChartProps {
  sessions: AttendanceSession[];
  classes: Classroom[];
  semester: SemesterType;
  academicYear: string;
  loading: boolean;
  onNavigateAttendance: () => void;
}

interface MonthlyBucket {
  monthKey: string; // YYYY-MM
  shortLabel: string; // e.g. "Des"
  fullLabel: string; // e.g. "Desember 2026"
  sessionsCount: number;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  totalRecords: number;
  attendancePct: number | null;
}

const MONTH_SHORT_ID = [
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
];

const MONTH_FULL_ID = [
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
];

function getSemesterMonthKeys(
  semester: SemesterType,
  academicYear: string
): { keys: string[]; rangeLabel: string } {
  const yearMatches = academicYear.match(/\d{4}/g);
  const fallbackYear = new Date().getFullYear();
  const startYear = yearMatches?.[0] ? Number(yearMatches[0]) : fallbackYear;
  const endYear = yearMatches?.[1] ? Number(yearMatches[1]) : startYear + 1;

  if (semester === 'Ganjil') {
    return {
      keys: ['07', '08', '09', '10', '11', '12'].map((mm) => `${startYear}-${mm}`),
      rangeLabel: `Juli–Desember ${startYear}`,
    };
  }

  return {
    keys: ['01', '02', '03', '04', '05', '06'].map((mm) => `${endYear}-${mm}`),
    rangeLabel: `Januari–Juni ${endYear}`,
  };
}

export function MonthlyAttendanceChart({
  sessions,
  classes,
  semester,
  academicYear,
  loading,
  onNavigateAttendance,
}: MonthlyAttendanceChartProps) {
  const [classFilter, setClassFilter] = useState<string>('all');
  const [chartMode, setChartMode] = useState<'rate' | 'stacked'>('rate');
  const [hoveredMonthKey, setHoveredMonthKey] = useState<string | null>(null);

  const filteredSessions = useMemo(
    () =>
      classFilter === 'all'
        ? sessions
        : sessions.filter((s) => s.classId === classFilter),
    [sessions, classFilter]
  );

  const { keys: monthKeys, rangeLabel } = useMemo(
    () => getSemesterMonthKeys(semester, academicYear),
    [semester, academicYear]
  );

  const buckets: MonthlyBucket[] = useMemo(() => {

    const grouped = new Map<
      string,
      { sessionsCount: number; hadir: number; sakit: number; izin: number; alpa: number }
    >();

    for (const s of filteredSessions) {
      const ym = (s.date || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      const cur = grouped.get(ym) || {
        sessionsCount: 0,
        hadir: 0,
        sakit: 0,
        izin: 0,
        alpa: 0,
      };
      cur.sessionsCount += 1;
      cur.hadir += s.summary?.hadir || 0;
      cur.sakit += s.summary?.sakit || 0;
      cur.izin += s.summary?.izin || 0;
      cur.alpa += s.summary?.alpa || 0;
      grouped.set(ym, cur);
    }

    return monthKeys.map((monthKey) => {
      const [yStr, mStr] = monthKey.split('-');
      const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
      const agg = grouped.get(monthKey) || {
        sessionsCount: 0,
        hadir: 0,
        sakit: 0,
        izin: 0,
        alpa: 0,
      };
      const totalRecords = agg.hadir + agg.sakit + agg.izin + agg.alpa;
      const attendancePct =
        totalRecords > 0 ? Math.round((agg.hadir / totalRecords) * 100) : null;

      return {
        monthKey,
        shortLabel: `${MONTH_SHORT_ID[mIdx]} '${yStr.slice(2)}`,
        fullLabel: `${MONTH_FULL_ID[mIdx]} ${yStr}`,
        sessionsCount: agg.sessionsCount,
        hadir: agg.hadir,
        sakit: agg.sakit,
        izin: agg.izin,
        alpa: agg.alpa,
        totalRecords,
        attendancePct,
      };
    });
  }, [filteredSessions, monthKeys]);

  const totals = useMemo(() => {
    return buckets.reduce(
      (acc, b) => {
        acc.sessionsCount += b.sessionsCount;
        acc.hadir += b.hadir;
        acc.sakit += b.sakit;
        acc.izin += b.izin;
        acc.alpa += b.alpa;
        acc.totalRecords += b.totalRecords;
        return acc;
      },
      { sessionsCount: 0, hadir: 0, sakit: 0, izin: 0, alpa: 0, totalRecords: 0 }
    );
  }, [buckets]);

  const overallPct =
    totals.totalRecords > 0
      ? Math.round((totals.hadir / totals.totalRecords) * 100)
      : null;

  const maxStackedTotal = useMemo(
    () => Math.max(1, ...buckets.map((b) => b.totalRecords)),
    [buckets]
  );

  const activeBucket =
    buckets.find((b) => b.monthKey === hoveredMonthKey) ||
    [...buckets].reverse().find((b) => b.sessionsCount > 0) ||
    buckets[buckets.length - 1];

  return (
    <section className="glass-panel rounded-xl p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Grafik Rekapitulasi Kehadiran Bulanan
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Semester {semester} ({rangeLabel}) ·{' '}
            {overallPct !== null
              ? `Rata-rata Hadir ${overallPct}% (${totals.sessionsCount} pertemuan)`
              : 'Belum ada catatan absensi pada semester ini'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter kelas untuk grafik kehadiran"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium glass-input text-slate-800 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
          >
            <option value="all">Semua Kelas</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                Kelas {c.name}
              </option>
            ))}
          </select>

          <div className="inline-flex p-0.5 glass-track rounded-lg">
            <button
              type="button"
              onClick={() => setChartMode('rate')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                chartMode === 'rate'
                  ? 'glass-tab-active'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Persentase (%)
            </button>
            <button
              type="button"
              onClick={() => setChartMode('stacked')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                chartMode === 'stacked'
                  ? 'glass-tab-active'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Jumlah Status
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="h-52 bg-slate-200/55 dark:bg-slate-800/55 rounded-lg animate-pulse" />
      ) : (
        <>
          {/* Bar Chart Area */}
          <div className="relative pt-2">
            {/* Horizontal Y-Axis Reference Lines */}
            <div className="grid grid-cols-6 gap-3 sm:gap-5 items-end h-52 border-b border-slate-300/45 dark:border-slate-700/45 pb-3 relative">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-6 bottom-3 flex flex-col justify-between"
              >
                <div className="border-t border-dashed border-slate-300/45 dark:border-slate-700/40" />
                <div className="border-t border-dashed border-slate-300/45 dark:border-slate-700/40" />
                <div className="border-t border-dashed border-slate-300/45 dark:border-slate-700/40" />
              </div>

              {buckets.map((b) => {
                const isSelected = activeBucket?.monthKey === b.monthKey;
                const hasData = b.sessionsCount > 0 && b.totalRecords > 0;

                const pctValue = b.attendancePct ?? 0;
                const rateBarColor =
                  pctValue >= 85
                    ? 'bg-emerald-600 dark:bg-emerald-500'
                    : pctValue >= 70
                    ? 'bg-blue-600 dark:bg-blue-500'
                    : 'bg-amber-600 dark:bg-amber-500';

                return (
                  <button
                    key={b.monthKey}
                    type="button"
                    onClick={() => setHoveredMonthKey(b.monthKey)}
                    onMouseEnter={() => setHoveredMonthKey(b.monthKey)}
                    className={`relative z-10 flex flex-col items-center justify-end h-full group focus:outline-none rounded-lg px-1 pt-2 transition-colors ${
                      isSelected
                        ? 'bg-white/55 dark:bg-slate-800/45'
                        : 'hover:bg-white/35 dark:hover:bg-slate-800/25'
                    }`}
                  >
                    <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200 mb-1.5">
                      {chartMode === 'rate'
                        ? hasData
                          ? `${b.attendancePct}%`
                          : '—'
                        : hasData
                        ? b.totalRecords
                        : '—'}
                    </span>

                    <div className="w-full max-w-[44px] h-32 bg-slate-200/55 dark:bg-slate-800/55 rounded-t-md flex flex-col justify-end overflow-hidden">
                      {chartMode === 'rate' ? (
                        hasData && (
                          <div
                            className={`w-full ${rateBarColor} rounded-t-md transition-all duration-300`}
                            style={{ height: `${Math.max(8, pctValue)}%` }}
                          />
                        )
                      ) : (
                        hasData && (
                          <div
                            className="w-full flex flex-col-reverse overflow-hidden rounded-t-md transition-all duration-300"
                            style={{
                              height: `${Math.max(
                                10,
                                Math.round((b.totalRecords / maxStackedTotal) * 100)
                              )}%`,
                            }}
                          >
                            {b.hadir > 0 && (
                              <div
                                className="w-full bg-emerald-600 dark:bg-emerald-500"
                                style={{
                                  height: `${(b.hadir / b.totalRecords) * 100}%`,
                                }}
                              />
                            )}
                            {b.sakit > 0 && (
                              <div
                                className="w-full bg-amber-500 dark:bg-amber-400"
                                style={{
                                  height: `${(b.sakit / b.totalRecords) * 100}%`,
                                }}
                              />
                            )}
                            {b.izin > 0 && (
                              <div
                                className="w-full bg-blue-500 dark:bg-blue-400"
                                style={{
                                  height: `${(b.izin / b.totalRecords) * 100}%`,
                                }}
                              />
                            )}
                            {b.alpa > 0 && (
                              <div
                                className="w-full bg-red-600 dark:bg-red-500"
                                style={{
                                  height: `${(b.alpa / b.totalRecords) * 100}%`,
                                }}
                              />
                            )}
                          </div>
                        )
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* X-Axis Month Labels */}
            <div className="grid grid-cols-6 gap-3 sm:gap-5 pt-2">
              {buckets.map((b) => {
                const isSelected = activeBucket?.monthKey === b.monthKey;
                return (
                  <div key={b.monthKey} className="text-center">
                    <span
                      className={`text-xs tabular-nums ${
                        isSelected
                          ? 'font-semibold text-amber-700 dark:text-amber-400'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {b.shortLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Month Detail & Legend Strip */}
          <div className="pt-2 border-t border-slate-300/45 dark:border-slate-700/45 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            {totals.sessionsCount === 0 ? (
              <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-slate-400">
                <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Belum ada catatan absensi pada Semester {semester} ({rangeLabel}).
                </span>
                <button
                  type="button"
                  onClick={onNavigateAttendance}
                  className="font-medium text-amber-700 dark:text-amber-400 hover:underline"
                >
                  Catat Absensi
                </button>
              </div>
            ) : (
              activeBucket && (
                <div className="text-slate-700 dark:text-slate-300 tabular-nums">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {activeBucket.fullLabel}
                  </span>
                  {' · '}
                  <span>{activeBucket.sessionsCount} pertemuan</span>
                  {' · '}
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                    {activeBucket.hadir} Hadir
                  </span>
                  {' · '}
                  <span className="text-amber-700 dark:text-amber-400">
                    {activeBucket.sakit} Sakit
                  </span>
                  {' · '}
                  <span className="text-blue-700 dark:text-blue-400">
                    {activeBucket.izin} Izin
                  </span>
                  {' · '}
                  <span className="text-red-700 dark:text-red-400">
                    {activeBucket.alpa} Alpa
                  </span>
                </div>
              )
            )}

            <div className="flex flex-wrap items-center gap-4 text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 dark:bg-emerald-500" />
                Hadir
              </span>
              {chartMode === 'stacked' && (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 dark:bg-amber-400" />
                    Sakit
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-blue-500 dark:bg-blue-400" />
                    Izin
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-red-600 dark:bg-red-500" />
                    Alpa
                  </span>
                </>
              )}
              {chartMode === 'rate' && (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 dark:bg-blue-500" />
                    70–84%
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-600 dark:bg-amber-500" />
                    &lt;70%
                  </span>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
