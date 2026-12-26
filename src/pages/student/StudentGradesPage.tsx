import { collection, collectionGroup, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { Award } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Ppa2025ReferencePanel } from '../../components/Ppa2025ReferencePanel';
import { useAuth } from '../../contexts/AuthContext';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  evaluateKktpResult,
  generateCompetencyDescription,
  getStoredCategoryLabel,
  KKTP_APPROACH_META,
  normalizeAveragesForDisplay,
  normalizeGradeCategory,
  PPA_2025_DEFAULT_INTERVAL_RANGES,
  PPA_GRADE_CATEGORY_META,
  sanitizeIntervalRanges,
} from '../../lib/grading';
import type {
  AssessmentScore,
  FinalGrade,
  GradeAssessment,
  GradeConfig,
  KktpApproach,
  KktpIntervalRanges,
} from '../../types/lms';

export function StudentGradesPage() {
  const { profile, effectiveClassId } = useAuth();
  const [scores, setScores] = useState<AssessmentScore[]>([]);
  const [assessMetaMap, setAssessMetaMap] = useState<Record<string, GradeAssessment>>({});
  const [finalGrade, setFinalGrade] = useState<FinalGrade | null>(null);
  const [kktpApproach, setKktpApproach] = useState<KktpApproach>('interval');
  const [intervalRanges, setIntervalRanges] = useState<KktpIntervalRanges>({
    ...PPA_2025_DEFAULT_INTERVAL_RANGES,
  });
  const [criteria, setCriteria] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!profile?.uid || !auth.currentUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [scSnap, fgSnap, cfgSnap, assSnap] = await Promise.all([
          getDocs(
            query(collectionGroup(db, 'scores'), where('studentUid', '==', profile.uid), limit(80))
          ),
          getDocs(
            query(collection(db, 'final_grades'), where('studentUid', '==', profile.uid), limit(1))
          ),
          effectiveClassId ? getDoc(doc(db, 'grade_configs', effectiveClassId)) : Promise.resolve(null),
          effectiveClassId
            ? getDocs(
                query(collection(db, 'grade_assessments'), where('classId', '==', effectiveClassId), limit(60))
              )
            : Promise.resolve(null),
        ]);
        if (!auth.currentUser) return;

        const scoreList = scSnap.docs.map((d) => d.data() as AssessmentScore);
        setScores(scoreList);

        if (assSnap) {
          const metaMap: Record<string, GradeAssessment> = {};
          assSnap.docs.forEach((d) => {
            metaMap[d.id] = { id: d.id, ...(d.data() as Omit<GradeAssessment, 'id'>) };
          });
          setAssessMetaMap(metaMap);
        }

        if (!fgSnap.empty) {
          setFinalGrade({
            id: fgSnap.docs[0].id,
            ...(fgSnap.docs[0].data() as Omit<FinalGrade, 'id'>),
          });
        }
        if (cfgSnap && cfgSnap.exists()) {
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
        handleFirestoreError(error, OperationType.LIST, 'scores');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [profile?.uid, effectiveClassId]);

  const safeRanges = sanitizeIntervalRanges(intervalRanges);
  const kktpThreshold = safeRanges.tier2Max + 1;
  const approachLabel = KKTP_APPROACH_META[kktpApproach].label;

  const norm = normalizeAveragesForDisplay(finalGrade?.averages);
  const kktp = finalGrade
    ? evaluateKktpResult(finalGrade.finalScore, kktpApproach, kktpThreshold, safeRanges)
    : null;
  const competencyDesc = finalGrade
    ? generateCompetencyDescription(
        finalGrade.averages,
        finalGrade.finalScore,
        kktpThreshold,
        kktpApproach,
        safeRanges
      )
    : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
          Capaian Nilai Matematika
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          PPA Edisi Revisi 2025 (BSKAP Kemendikdasmen RI) · Pendekatan KKTP:{' '}
          <strong className="text-slate-800 dark:text-slate-200">{approachLabel}</strong>.
        </p>
      </div>

      {finalGrade && kktp && (
        <div className="glass-panel rounded-xl p-6 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-4 items-center">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Asesmen Awal</p>
              <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {norm.awal || '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Formatif (Proses)</p>
              <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {norm.formatif || '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Sumatif LM</p>
              <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {norm.pts}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Sumatif AS</p>
              <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {norm.pas}
              </p>
            </div>
            <div className="col-span-2 sm:text-right space-y-0.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Skor Sumatif &amp; Capaian KKTP
              </p>
              <p className={`text-2xl font-bold tabular-nums ${kktp.textClass}`}>
                {finalGrade.finalScore} · {kktp.label}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {kktpApproach === 'deskripsi'
                  ? `${kktp.statusLabel} (Ambang ${kktpThreshold})`
                  : `Tahap ${kktp.learningStage} · ${kktp.statusLabel} (Ambang ${kktpThreshold})`}
              </p>
            </div>
          </div>

          {competencyDesc && (
            <div className={`p-4 rounded-lg border space-y-2 ${kktp.softBgClass}`}>
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Deskripsi Capaian &amp; Refleksi Belajar (PPA 2025)
                </p>
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed mt-0.5">
                  {competencyDesc}
                </p>
              </div>
              {finalGrade.teacherFeedback && (
                <p className="pt-2 border-t border-slate-300/45 dark:border-slate-700/45 text-xs text-slate-800 dark:text-slate-100 leading-relaxed">
                  <strong>Umpan Balik &amp; Tindak Lanjut Guru:</strong> {finalGrade.teacherFeedback}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <Ppa2025ReferencePanel
        threshold={kktpThreshold}
        approach={kktpApproach}
        intervalRanges={safeRanges}
        criteria={criteria}
      />

      <div className="glass-panel rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Memuat nilai...
          </div>
        ) : scores.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Award className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Belum ada data nilai yang dipublikasikan.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 min-w-[180px]">Asesmen &amp; Lingkup Materi</th>
                  <th className="py-3 px-4">Jenis / Tanggal</th>
                  <th className="py-3 px-4 min-w-[180px]">Umpan Balik / Tindak Lanjut</th>
                  <th className="py-3 px-4">Capaian KKTP</th>
                  <th className="py-3 px-4 text-right">Skor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                {scores.map((sc, i) => {
                  const meta = assessMetaMap[sc.assessmentId];
                  const normCat = normalizeGradeCategory(sc.category);
                  const nature = PPA_GRADE_CATEGORY_META[normCat].nature;
                  const tier = evaluateKktpResult(
                    sc.score,
                    kktpApproach,
                    kktpThreshold,
                    safeRanges,
                    sc.criteriaAchieved
                  );
                  return (
                    <tr key={i} className="hover:bg-white/45 dark:hover:bg-slate-800/40 align-top">
                      <td className="py-3 px-4 space-y-0.5">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {meta?.title || getStoredCategoryLabel(sc.category)}
                        </p>
                        {(meta?.materialScope || meta?.technique || meta?.instrument) && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {[meta?.materialScope, meta?.technique, meta?.instrument]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                        <p className="font-medium">{nature}</p>
                        {meta?.date && (
                          <p className="text-[11px] text-slate-500 tabular-nums">{meta.date}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {sc.note || '—'}
                      </td>
                      <td className={`py-3 px-4 text-xs font-semibold ${tier.textClass}`}>
                        {tier.label}
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {sc.score}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
