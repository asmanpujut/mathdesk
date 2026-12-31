import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Printer,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Ppa2025ReferencePanel } from '../../components/Ppa2025ReferencePanel';
import { PrintHeaderBlock, PrintSignatureBlock } from '../../components/PrintReportChrome';
import { useAuth } from '../../contexts/AuthContext';
import { exportRowsToCSV, exportRowsToExcel, printReport } from '../../lib/export';
import { auth, db, handleFirestoreError, OperationType, sanitizeId } from '../../lib/firebase';
import { exportClassGradeRecapPDF } from '../../lib/gradeRecapPdf';
import { resolveMathTeacherInfo } from '../../lib/pdfPrintHelpers';
import { normalizeStudentsByName } from '../../lib/studentOrder';
import {
  computeWeightedFinalScore,
  evaluateKktpResult,
  generateCompetencyDescription,
  getKktpTiers,
  getStoredCategoryLabel,
  isSummativeCategory,
  KKTP_APPROACH_META,
  normalizeAveragesForDisplay,
  normalizeGradeCategory,
  PPA_2025_DEFAULT_INTERVAL_RANGES,
  PPA_2025_DEFAULT_WEIGHTS,
  PPA_ASSESSMENT_SPEC_BY_CATEGORY,
  PPA_CATEGORY_ORDER,
  PPA_GRADE_CATEGORY_META,
  sanitizeIntervalRanges,
} from '../../lib/grading';
import {
  FIELD_LIMITS,
  type AcademicSettings,
  type AssessmentScore,
  type Classroom,
  type ClassStudent,
  type FinalGrade,
  type GradeAssessment,
  type GradeCategory,
  type GradeConfig,
  type GradeWeights,
  type KktpApproach,
  type KktpIntervalRanges,
  type SemesterType,
} from '../../types/lms';

interface AdminGradesPageProps {
  classes: Classroom[];
  academicSettings: AcademicSettings;
  appName?: string;
}

const DEFAULT_WEIGHTS: GradeWeights = PPA_2025_DEFAULT_WEIGHTS;

export function AdminGradesPage({ classes, academicSettings, appName = 'MathDesk' }: AdminGradesPageProps) {
  const { profile } = useAuth();
  const mathTeacher = resolveMathTeacherInfo(profile, academicSettings);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [config, setConfig] = useState<GradeConfig | null>(null);
  const [configSemester, setConfigSemester] = useState<SemesterType>(academicSettings.activeSemester);
  const [configAcademicYear, setConfigAcademicYear] = useState(academicSettings.academicYear);
  const [weights, setWeights] = useState<GradeWeights>(DEFAULT_WEIGHTS);
  const [kktpApproach, setKktpApproach] = useState<KktpApproach>('interval');
  const [intervalRanges, setIntervalRanges] = useState<KktpIntervalRanges>({
    ...PPA_2025_DEFAULT_INTERVAL_RANGES,
  });
  const [criteriaText, setCriteriaText] = useState('');
  const [assessments, setAssessments] = useState<GradeAssessment[]>([]);
  const [scoresMap, setScoresMap] = useState<Record<string, Record<string, number>>>({});
  const [criteriaMap, setCriteriaMap] = useState<Record<string, Record<string, boolean>>>({});
  const [notesMap, setNotesMap] = useState<Record<string, Record<string, string>>>({});
  const [finalGrades, setFinalGrades] = useState<FinalGrade[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<'all' | GradeCategory>('all');

  const [showConfig, setShowConfig] = useState(false);
  const [showNewAssess, setShowNewAssess] = useState(false);
  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string>('');
  const [draftScores, setDraftScores] = useState<Record<string, number>>({});
  const [draftCriteria, setDraftCriteria] = useState<Record<string, boolean>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  // New assessment form
  const [assessTitle, setAssessTitle] = useState('');
  const [assessCategory, setAssessCategory] = useState<GradeCategory>('formatif');
  const [assessDate, setAssessDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [assessScope, setAssessScope] = useState('');
  const [assessTechnique, setAssessTechnique] = useState<string>(
    PPA_ASSESSMENT_SPEC_BY_CATEGORY.formatif.techniques[0]
  );
  const [assessInstrument, setAssessInstrument] = useState<string>(
    PPA_ASSESSMENT_SPEC_BY_CATEGORY.formatif.instruments[0]
  );
  const [customTechnique, setCustomTechnique] = useState(false);
  const [customInstrument, setCustomInstrument] = useState(false);

  // Edit assessment modal
  const [editingAssess, setEditingAssess] = useState<GradeAssessment | null>(null);
  const [editAssessTitle, setEditAssessTitle] = useState('');
  const [editAssessCategory, setEditAssessCategory] = useState<GradeCategory>('formatif');
  const [editAssessDate, setEditAssessDate] = useState('');
  const [editAssessScope, setEditAssessScope] = useState('');
  const [editAssessTechnique, setEditAssessTechnique] = useState('');
  const [editAssessInstrument, setEditAssessInstrument] = useState('');
  const [editCustomTechnique, setEditCustomTechnique] = useState(false);
  const [editCustomInstrument, setEditCustomInstrument] = useState(false);

  // Teacher feedback per student on final grade recap
  const [editingFeedbackFor, setEditingFeedbackFor] = useState<{
    studentUid: string;
    studentName: string;
    text: string;
  } | null>(null);

  // Delete assessment confirmation
  const [deletingAssess, setDeletingAssess] = useState<GradeAssessment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const safeRanges = sanitizeIntervalRanges(intervalRanges);
  const effectiveKkm = safeRanges.tier2Max + 1;
  const parsedCriteria = criteriaText
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);

  useEffect(() => {
    if (!selectedClassId && classes.length > 0) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  const loadClassGradebook = async (classId: string, preserveSelection = false) => {
    if (!classId || !auth.currentUser) return;
    try {
      const [stSnap, cfgSnap, assSnap, fgSnap] = await Promise.all([
        getDocs(
          query(collection(db, 'classes', classId, 'students'), orderBy('absenNumber', 'asc'), limit(100))
        ),
        getDoc(doc(db, 'grade_configs', classId)),
        getDocs(query(collection(db, 'grade_assessments'), where('classId', '==', classId), limit(60))),
        getDocs(query(collection(db, 'final_grades'), where('classId', '==', classId), limit(100))),
      ]);
      if (!auth.currentUser) return;

      setStudents(normalizeStudentsByName(stSnap.docs.map((d) => d.data() as ClassStudent)));

      if (cfgSnap.exists()) {
        const cfg = cfgSnap.data() as GradeConfig;
        setConfig(cfg);
        setConfigSemester(cfg.semester || academicSettings.activeSemester);
        setConfigAcademicYear(cfg.academicYear || academicSettings.academicYear);
        const wPts = Number(cfg.weights?.pts ?? 0);
        const wPas = Number(cfg.weights?.pas ?? 0);
        setWeights({
          tugas: 0,
          kuis: 0,
          pts: wPts + wPas > 0 ? wPts : PPA_2025_DEFAULT_WEIGHTS.pts,
          pas: wPts + wPas > 0 ? wPas : PPA_2025_DEFAULT_WEIGHTS.pas,
        });
        setKktpApproach(cfg.kktpApproach || 'interval');
        setIntervalRanges(sanitizeIntervalRanges(cfg.intervalRanges, cfg.kkm));
        setCriteriaText((cfg.kktpCriteria || []).join('\n'));
      } else {
        setConfig(null);
        setConfigSemester(academicSettings.activeSemester);
        setConfigAcademicYear(academicSettings.academicYear);
        setWeights({ ...DEFAULT_WEIGHTS });
        setKktpApproach('interval');
        setIntervalRanges({ ...PPA_2025_DEFAULT_INTERVAL_RANGES });
        setCriteriaText('');
      }

      const assList = assSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<GradeAssessment, 'id'>) }))
        .sort((a, b) => b.date.localeCompare(a.date));
      setAssessments(assList);

      const sMap: Record<string, Record<string, number>> = {};
      const cMap: Record<string, Record<string, boolean>> = {};
      const nMap: Record<string, Record<string, string>> = {};
      const scoreSnapshots = await Promise.all(
        assList.map((ass) =>
          getDocs(query(collection(db, 'grade_assessments', ass.id, 'scores'), limit(100)))
        )
      );
      if (!auth.currentUser) return;

      assList.forEach((ass, idx) => {
        sMap[ass.id] = {};
        cMap[ass.id] = {};
        nMap[ass.id] = {};
        scoreSnapshots[idx].docs.forEach((d) => {
          const sc = d.data() as AssessmentScore;
          sMap[ass.id][sc.studentUid] = sc.score;
          if (typeof sc.criteriaAchieved === 'boolean') {
            cMap[ass.id][sc.studentUid] = sc.criteriaAchieved;
          }
          if (sc.note) nMap[ass.id][sc.studentUid] = sc.note;
        });
      });
      setScoresMap(sMap);
      setCriteriaMap(cMap);
      setNotesMap(nMap);

      const currentStillExists = preserveSelection && assList.some((a) => a.id === selectedAssessmentId);
      const nextSelectedId = currentStillExists ? selectedAssessmentId : assList[0]?.id || '';
      setSelectedAssessmentId(nextSelectedId);
      setDraftScores(nextSelectedId ? sMap[nextSelectedId] || {} : {});
      setDraftCriteria(nextSelectedId ? cMap[nextSelectedId] || {} : {});
      setDraftNotes(nextSelectedId ? nMap[nextSelectedId] || {} : {});

      setFinalGrades(
        fgSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FinalGrade, 'id'>) }))
      );
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, `grade_assessments/${classId}`);
    }
  };

  useEffect(() => {
    if (selectedClassId) {
      setSelectedAssessmentId('');
      loadClassGradebook(selectedClassId, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClassId]);

  useEffect(() => {
    if (selectedAssessmentId) {
      setDraftScores(scoresMap[selectedAssessmentId] || {});
      setDraftCriteria(criteriaMap[selectedAssessmentId] || {});
      setDraftNotes(notesMap[selectedAssessmentId] || {});
    }
  }, [selectedAssessmentId, scoresMap, criteriaMap, notesMap]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3800);
  };

  const recomputeFinalGrades = async (
    targetClassId: string,
    targetStudents: ClassStudent[],
    targetAssessments: GradeAssessment[],
    targetScoresMap: Record<string, Record<string, number>>,
    targetWeights: GradeWeights,
    targetRanges: KktpIntervalRanges,
    targetApproach: KktpApproach,
    existingFinals: FinalGrade[]
  ) => {
    const existingMap = new Map(existingFinals.map((f) => [f.studentUid, f]));
    const safeR = sanitizeIntervalRanges(targetRanges);
    const threshold = safeR.tier2Max + 1;
    const batch = writeBatch(db);

    for (const st of targetStudents) {
      const catBuckets: Record<GradeCategory, number[]> = {
        awal: [],
        formatif: [],
        pts: [],
        pas: [],
      };
      targetAssessments.forEach((ass) => {
        const sc = targetScoresMap[ass.id]?.[st.uid];
        if (sc !== undefined && !Number.isNaN(sc)) {
          const normCat = normalizeGradeCategory(ass.category);
          catBuckets[normCat].push(sc);
        }
      });

      const averages: Record<GradeCategory, number> = {
        awal: 0,
        formatif: 0,
        pts: 0,
        pas: 0,
      };
      PPA_CATEGORY_ORDER.forEach((cat) => {
        const arr = catBuckets[cat];
        averages[cat] =
          arr.length > 0
            ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 100) / 100
            : 0;
      });

      const { finalScore, predicate } = computeWeightedFinalScore(
        averages,
        targetWeights,
        threshold,
        targetApproach,
        safeR
      );

      const prevFeedback = existingMap.get(st.uid)?.teacherFeedback;
      const payload: Record<string, unknown> = {
        classId: targetClassId,
        studentUid: st.uid,
        studentName: st.displayName,
        averages,
        finalScore,
        predicate,
        updatedAt: serverTimestamp(),
      };
      if (prevFeedback) {
        payload.teacherFeedback = prevFeedback.slice(0, FIELD_LIMITS.FEEDBACK_MAX);
      }

      batch.set(doc(db, 'final_grades', `${targetClassId}_${st.uid}`), payload);
    }
    await batch.commit();
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedClassId) return;
    setSaving(true);
    const cleanYear = configAcademicYear.trim().slice(0, 20);
    const validYear = cleanYear.length >= 4 ? cleanYear : academicSettings.academicYear;
    const cleanRanges = sanitizeIntervalRanges(intervalRanges);
    const threshold = cleanRanges.tier2Max + 1;
    const cleanWeights: GradeWeights = {
      tugas: 0,
      kuis: 0,
      pts: Math.max(0, Math.min(100, Number(weights.pts) || 0)),
      pas: Math.max(0, Math.min(100, Number(weights.pas) || 0)),
    };

    try {
      await setDoc(doc(db, 'grade_configs', selectedClassId), {
        classId: selectedClassId,
        academicYear: validYear,
        semester: configSemester,
        weights: cleanWeights,
        kkm: threshold,
        kktpApproach,
        intervalRanges: cleanRanges,
        kktpCriteria: parsedCriteria,
        updatedAt: serverTimestamp(),
      });
      await recomputeFinalGrades(
        selectedClassId,
        students,
        assessments,
        scoresMap,
        cleanWeights,
        cleanRanges,
        kktpApproach,
        finalGrades
      );
      await loadClassGradebook(selectedClassId, true);
      setShowConfig(false);
      showNotice(
        `Pengaturan bobot sumatif & pendekatan KKTP (${KKTP_APPROACH_META[kktpApproach].label}) disimpan.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `grade_configs/${selectedClassId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAssessment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedClassId || !profile?.uid || !assessTitle.trim()) return;
    setSaving(true);
    const id = sanitizeId(`nilai_${selectedClassId}_${Date.now()}`);
    try {
      await setDoc(doc(db, 'grade_assessments', id), {
        classId: selectedClassId,
        title: assessTitle.trim().slice(0, 160),
        category: assessCategory,
        maxScore: 100,
        date: assessDate,
        materialScope: assessScope.trim().slice(0, FIELD_LIMITS.MATERIAL_SCOPE_MAX),
        technique: assessTechnique.trim().slice(0, FIELD_LIMITS.TECHNIQUE_MAX),
        instrument: assessInstrument.trim().slice(0, FIELD_LIMITS.INSTRUMENT_MAX),
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      });
      setAssessTitle('');
      setAssessScope('');
      setShowNewAssess(false);
      await loadClassGradebook(selectedClassId, false);
      setSelectedAssessmentId(id);
      showNotice('Instrumen asesmen baru ditambahkan.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `grade_assessments/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const openEditAssessment = (ass: GradeAssessment) => {
    const normCat = normalizeGradeCategory(ass.category);
    const spec = PPA_ASSESSMENT_SPEC_BY_CATEGORY[normCat];
    const tech = ass.technique || spec.techniques[0];
    const inst = ass.instrument || spec.instruments[0];
    setEditingAssess(ass);
    setEditAssessTitle(ass.title);
    setEditAssessCategory(normCat);
    setEditAssessDate(ass.date);
    setEditAssessScope(ass.materialScope || '');
    setEditAssessTechnique(tech);
    setEditAssessInstrument(inst);
    setEditCustomTechnique(Boolean(ass.technique) && !spec.techniques.includes(ass.technique!));
    setEditCustomInstrument(Boolean(ass.instrument) && !spec.instruments.includes(ass.instrument!));
  };

  const handleAssessCategoryChange = (nextCat: GradeCategory) => {
    const spec = PPA_ASSESSMENT_SPEC_BY_CATEGORY[nextCat];
    setAssessCategory(nextCat);
    setCustomTechnique(false);
    setCustomInstrument(false);
    setAssessTechnique(spec.techniques[0]);
    setAssessInstrument(spec.instruments[0]);
  };

  const handleEditAssessCategoryChange = (nextCat: GradeCategory) => {
    const spec = PPA_ASSESSMENT_SPEC_BY_CATEGORY[nextCat];
    setEditAssessCategory(nextCat);
    if (!spec.techniques.includes(editAssessTechnique)) {
      setEditAssessTechnique(spec.techniques[0]);
      setEditCustomTechnique(false);
    }
    if (!spec.instruments.includes(editAssessInstrument)) {
      setEditAssessInstrument(spec.instruments[0]);
      setEditCustomInstrument(false);
    }
  };

  const handleUpdateAssessment = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingAssess || !editAssessTitle.trim() || !selectedClassId) return;
    setSaving(true);
    const cleanTitle = editAssessTitle.trim().slice(0, 160);
    const categoryChanged = editAssessCategory !== editingAssess.category;
    const cleanScope = editAssessScope.trim().slice(0, FIELD_LIMITS.MATERIAL_SCOPE_MAX);
    const cleanTechnique = editAssessTechnique.trim().slice(0, FIELD_LIMITS.TECHNIQUE_MAX);
    const cleanInstrument = editAssessInstrument.trim().slice(0, FIELD_LIMITS.INSTRUMENT_MAX);

    try {
      await updateDoc(doc(db, 'grade_assessments', editingAssess.id), {
        title: cleanTitle,
        category: editAssessCategory,
        date: editAssessDate,
        materialScope: cleanScope,
        technique: cleanTechnique,
        instrument: cleanInstrument,
      });

      if (categoryChanged) {
        const scSnap = await getDocs(
          query(collection(db, 'grade_assessments', editingAssess.id, 'scores'), limit(120))
        );
        if (!scSnap.empty) {
          const batch = writeBatch(db);
          scSnap.docs.forEach((d) =>
            batch.update(d.ref, {
              category: editAssessCategory,
              updatedAt: serverTimestamp(),
            })
          );
          await batch.commit();
        }
        const updatedAssessments = assessments.map((a) =>
          a.id === editingAssess.id
            ? {
                ...a,
                title: cleanTitle,
                category: editAssessCategory,
                date: editAssessDate,
                materialScope: cleanScope,
                technique: cleanTechnique,
                instrument: cleanInstrument,
              }
            : a
        );
        await recomputeFinalGrades(
          selectedClassId,
          students,
          updatedAssessments,
          scoresMap,
          weights,
          safeRanges,
          kktpApproach,
          finalGrades
        );
      }

      setEditingAssess(null);
      await loadClassGradebook(selectedClassId, true);
      showNotice(`Instrumen "${cleanTitle}" berhasil diperbarui.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `grade_assessments/${editingAssess.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteAssessment = async () => {
    if (!deletingAssess || !selectedClassId) return;
    setDeleting(true);
    try {
      const scSnap = await getDocs(
        query(collection(db, 'grade_assessments', deletingAssess.id, 'scores'), limit(120))
      );
      const batch = writeBatch(db);
      scSnap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(db, 'grade_assessments', deletingAssess.id));
      await batch.commit();

      const remainingAssessments = assessments.filter((a) => a.id !== deletingAssess.id);
      const remainingScoresMap = { ...scoresMap };
      delete remainingScoresMap[deletingAssess.id];

      await recomputeFinalGrades(
        selectedClassId,
        students,
        remainingAssessments,
        remainingScoresMap,
        weights,
        safeRanges,
        kktpApproach,
        finalGrades
      );

      const deletedTitle = deletingAssess.title;
      setDeletingAssess(null);
      await loadClassGradebook(selectedClassId, false);
      showNotice(`Instrumen "${deletedTitle}" beserta nilainya telah dihapus.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `grade_assessments/${deletingAssess.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveScores = async () => {
    const activeAss = assessments.find((a) => a.id === selectedAssessmentId);
    if (!activeAss || !selectedClassId) return;
    setSaving(true);
    try {
      const batch = writeBatch(db);
      const nextMap = { ...scoresMap, [activeAss.id]: { ...(scoresMap[activeAss.id] || {}) } };
      const tiers = getKktpTiers(kktpApproach, effectiveKkm, safeRanges);

      for (const st of students) {
        const rawScore = draftScores[st.uid];
        const hasCrit = typeof draftCriteria[st.uid] === 'boolean';
        let val = Number.isFinite(rawScore) ? Math.min(100, Math.max(0, Number(rawScore))) : 0;

        if (kktpApproach === 'deskripsi' && hasCrit && (rawScore === undefined || Number.isNaN(rawScore))) {
          val = draftCriteria[st.uid] ? tiers[1].representativeScore : tiers[0].representativeScore;
        }

        const criteriaAchieved =
          kktpApproach === 'deskripsi'
            ? hasCrit
              ? draftCriteria[st.uid]
              : val >= effectiveKkm
            : val >= effectiveKkm;

        nextMap[activeAss.id][st.uid] = val;
        batch.set(doc(db, 'grade_assessments', activeAss.id, 'scores', st.uid), {
          assessmentId: activeAss.id,
          studentUid: st.uid,
          studentName: st.displayName,
          classId: selectedClassId,
          category: activeAss.category,
          score: val,
          criteriaAchieved,
          note: (draftNotes[st.uid] || '').trim().slice(0, FIELD_LIMITS.FEEDBACK_MAX),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await recomputeFinalGrades(
        selectedClassId,
        students,
        assessments,
        nextMap,
        weights,
        safeRanges,
        kktpApproach,
        finalGrades
      );
      await loadClassGradebook(selectedClassId, true);
      showNotice(`Nilai & umpan balik "${activeAss.title}" disimpan. Rekap nilai akhir diperbarui.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `grade_assessments/${activeAss.id}/scores`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStudentScore = async (st: ClassStudent) => {
    const activeAss = assessments.find((a) => a.id === selectedAssessmentId);
    if (!activeAss || !selectedClassId) return;
    setSaving(true);
    try {
      await deleteDoc(doc(db, 'grade_assessments', activeAss.id, 'scores', st.uid));
      const nextMap = { ...scoresMap, [activeAss.id]: { ...(scoresMap[activeAss.id] || {}) } };
      delete nextMap[activeAss.id][st.uid];
      await recomputeFinalGrades(
        selectedClassId,
        students,
        assessments,
        nextMap,
        weights,
        safeRanges,
        kktpApproach,
        finalGrades
      );
      await loadClassGradebook(selectedClassId, true);
      showNotice(`Nilai ${st.displayName} pada ${activeAss.title} dihapus.`);
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `grade_assessments/${activeAss.id}/scores/${st.uid}`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStudentFeedback = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingFeedbackFor || !selectedClassId) return;
    setSaving(true);
    const { studentUid, studentName, text } = editingFeedbackFor;
    const cleanText = text.trim().slice(0, FIELD_LIMITS.FEEDBACK_MAX);
    const docId = `${selectedClassId}_${studentUid}`;
    const existing = finalGrades.find((f) => f.studentUid === studentUid);
    try {
      if (existing) {
        await updateDoc(doc(db, 'final_grades', existing.id), {
          teacherFeedback: cleanText,
          updatedAt: serverTimestamp(),
        });
      } else {
        const tier = evaluateKktpResult(0, kktpApproach, effectiveKkm, safeRanges);
        await setDoc(doc(db, 'final_grades', docId), {
          classId: selectedClassId,
          studentUid,
          studentName,
          averages: { awal: 0, formatif: 0, pts: 0, pas: 0 },
          finalScore: 0,
          predicate: tier.predicate,
          teacherFeedback: cleanText,
          updatedAt: serverTimestamp(),
        });
      }
      setEditingFeedbackFor(null);
      await loadClassGradebook(selectedClassId, true);
      showNotice(`Umpan balik & tindak lanjut untuk ${studentName} disimpan.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `final_grades/${docId}`);
    } finally {
      setSaving(false);
    }
  };

  const filteredAssessments =
    categoryFilter === 'all'
      ? assessments
      : assessments.filter((a) => normalizeGradeCategory(a.category) === categoryFilter);
  const activeAssessment = assessments.find((a) => a.id === selectedAssessmentId) || null;
  const activeClassName = classes.find((c) => c.id === selectedClassId)?.name || 'Kelas';
  const totalSumatifWeight = (Number(weights.pts) || 0) + (Number(weights.pas) || 0);
  const activeTiers = getKktpTiers(kktpApproach, effectiveKkm, safeRanges);
  const finalMap = new Map(finalGrades.map((fg) => [fg.studentUid, fg]));
  const approachLabel = KKTP_APPROACH_META[kktpApproach].label;

  const buildRecapExport = () => {
    const headers = [
      'No',
      'Nama Siswa',
      'Asesmen Awal',
      'Asesmen Formatif',
      'Sumatif Lingkup Materi',
      'Sumatif Akhir Semester',
      'Skor Akhir (Bobot Sumatif)',
      'Pendekatan KKTP',
      'Capaian KKTP',
      'Status Ketuntasan',
      'Tahap Belajar',
      'Rekomendasi Tindak Lanjut',
      'Umpan Balik / Tindak Lanjut Guru',
      'Deskripsi Capaian (PPA 2025)',
    ];
    const rows = students.map((st) => {
      const fg = finalMap.get(st.uid);
      const norm = normalizeAveragesForDisplay(fg?.averages);
      const val = fg?.finalScore ?? 0;
      const tier = evaluateKktpResult(val, kktpApproach, effectiveKkm, safeRanges);
      const desc = generateCompetencyDescription(
        fg?.averages,
        val,
        effectiveKkm,
        kktpApproach,
        safeRanges
      );
      return [
        st.absenNumber,
        st.displayName,
        norm.awal,
        norm.formatif,
        norm.pts,
        norm.pas,
        val,
        approachLabel,
        kktpApproach === 'interval' ? `${tier.label} (${tier.rangeLabel})` : tier.label,
        tier.statusLabel,
        tier.learningStage,
        tier.followUp,
        fg?.teacherFeedback || '',
        desc,
      ];
    });
    return { headers, rows };
  };

  const handleExportCSV = () => {
    const { headers, rows } = buildRecapExport();
    exportRowsToCSV(`Rekap_Nilai_PPA2025_${activeClassName}`, headers, rows);
  };

  const handleExportExcel = () => {
    const { headers, rows } = buildRecapExport();
    exportRowsToExcel(`Rekap_Nilai_PPA2025_${activeClassName}`, activeClassName, headers, rows);
  };

  const handleExportActiveAssessmentExcel = () => {
    if (!activeAssessment) return;
    const headers = [
      'No',
      'Nama Siswa',
      'Jenis Asesmen',
      'Judul Instrumen',
      'Tanggal',
      'Lingkup Materi',
      'Teknik',
      'Instrumen',
      'Skor (0-100)',
      'Pendekatan KKTP',
      'Capaian KKTP',
      'Status Ketuntasan',
      'Umpan Balik / Tindak Lanjut',
    ];
    const rows = students.map((st) => {
      const rawSc: number | undefined = scoresMap[activeAssessment.id]?.[st.uid];
      const hasScore = typeof rawSc === 'number' && !Number.isNaN(rawSc);
      const crit = criteriaMap[activeAssessment.id]?.[st.uid];
      const tier = hasScore
        ? evaluateKktpResult(rawSc, kktpApproach, effectiveKkm, safeRanges, crit)
        : null;
      return [
        st.absenNumber,
        st.displayName,
        getStoredCategoryLabel(activeAssessment.category),
        activeAssessment.title,
        activeAssessment.date,
        activeAssessment.materialScope || '-',
        activeAssessment.technique || '-',
        activeAssessment.instrument || '-',
        hasScore ? rawSc : '',
        approachLabel,
        tier ? (kktpApproach === 'interval' ? `${tier.label} (${tier.rangeLabel})` : tier.label) : '-',
        tier ? tier.statusLabel : '-',
        notesMap[activeAssessment.id]?.[st.uid] || '',
      ];
    });
    exportRowsToExcel(
      `Instrumen_${sanitizeId(activeAssessment.title)}_${activeClassName}`,
      activeClassName,
      headers,
      rows
    );
  };

  const handleExportInstrumentsListExcel = () => {
    const headers = [
      'Tanggal Pelaksanaan',
      'Jenis Asesmen',
      'Bobot Rapor',
      'Judul Asesmen',
      'Lingkup Materi',
      'Teknik Asesmen',
      'Instrumen Asesmen',
      'Jumlah Murid Dinilai',
      'Rata-Rata Skor',
    ];
    const rows = assessments.map((ass) => {
      const scObj = scoresMap[ass.id] || {};
      const vals = Object.values(scObj).filter((v) => typeof v === 'number' && !Number.isNaN(v));
      const avg = vals.length > 0 ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : 0;
      return [
        ass.date,
        getStoredCategoryLabel(ass.category),
        isSummativeCategory(ass.category) ? 'Masuk Bobot Sumatif' : 'Diagnostik / Formatif (0%)',
        ass.title,
        ass.materialScope || '-',
        ass.technique || '-',
        ass.instrument || '-',
        vals.length,
        avg,
      ];
    });
    exportRowsToExcel(`Daftar_Instrumen_PPA2025_${activeClassName}`, activeClassName, headers, rows);
  };

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100">
            Pengelolaan Nilai &amp; Asesmen (PPA 2025)
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Semester {config?.semester || academicSettings.activeSemester} · TA{' '}
            {config?.academicYear || academicSettings.academicYear} · Pendekatan KKTP:{' '}
            <strong className="text-navy-800 dark:text-slate-200">{approachLabel}</strong> (Ambang {effectiveKkm}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Pilih Kelas"
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="px-3 py-2 text-sm glass-input border text-navy-900 dark:text-slate-100 rounded-lg font-medium"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                Kelas {c.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowConfig((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium glass-input border text-navy-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg whitespace-nowrap"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Bobot Sumatif &amp; KKTP</span>
          </button>

          <button
            type="button"
            onClick={() => setShowNewAssess((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs btn-gold font-semibold rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Instrumen</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="no-print px-4 py-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Configuration Panel: Bobot Sumatif & 3 Pendekatan KKTP */}
      {showConfig && (
        <form onSubmit={handleSaveConfig} className="no-print glass-panel rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
                Pengaturan Bobot Sumatif &amp; Pendekatan KKTP — {activeClassName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Sesuai PPA Edisi Revisi 2025 (BSKAP Kemendikdasmen RI), pilih salah satu dari 3 pendekatan resmi KKTP.
              </p>
            </div>
            <span
              className={`text-xs font-semibold tabular-nums ${
                totalSumatifWeight === 100
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              Total Bobot Sumatif: {totalSumatifWeight}%
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pb-4 border-b border-slate-300/45 dark:border-slate-700/45">
            <div>
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                Semester Kelas
              </label>
              <select
                value={configSemester}
                onChange={(e) => setConfigSemester(e.target.value as SemesterType)}
                className="w-full px-3 py-2 text-sm border border-slate-300/55 dark:border-slate-700/55 glass-input text-navy-900 dark:text-slate-100 rounded-lg"
              >
                <option value="Ganjil">Semester Ganjil</option>
                <option value="Genap">Semester Genap</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                Tahun Ajaran
              </label>
              <input
                type="text"
                minLength={4}
                maxLength={20}
                required
                value={configAcademicYear}
                onChange={(e) => setConfigAcademicYear(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300/55 dark:border-slate-700/55 glass-input text-navy-900 dark:text-slate-100 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                Bobot Sumatif LM (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={weights.pts}
                onChange={(e) => setWeights((prev) => ({ ...prev, pts: Number(e.target.value) }))}
                className="w-full px-3 py-2 text-sm border border-slate-300/55 dark:border-slate-700/55 glass-input text-navy-900 dark:text-slate-100 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                Bobot Sumatif AS (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={weights.pas}
                onChange={(e) => setWeights((prev) => ({ ...prev, pas: Number(e.target.value) }))}
                className="w-full px-3 py-2 text-sm border border-slate-300/55 dark:border-slate-700/55 glass-input text-navy-900 dark:text-slate-100 rounded-lg tabular-nums"
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Catatan: <strong>Asesmen Awal (Formatif Awal)</strong> dan <strong>Asesmen Formatif (Proses)</strong> tidak diberi bobot nilai akhir rapor karena berfungsi sebagai pemetaan kesiapan dan umpan balik perbaikan pembelajaran.
          </p>

          {/* Pilih Pendekatan KKTP */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-navy-800 dark:text-slate-200">
              Pendekatan Pengukuran KKTP (Resmi PPA Edisi Revisi 2025)
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(['interval', 'rubrik', 'deskripsi'] as KktpApproach[]).map((key) => {
                const info = KKTP_APPROACH_META[key];
                const active = kktpApproach === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setKktpApproach(key)}
                    className={`p-3.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-amber-500/10 dark:bg-amber-400/15 border-amber-500 dark:border-amber-400'
                        : 'glass-subtle border-slate-300/55 dark:border-slate-700/55 hover:bg-white/60 dark:hover:bg-slate-800/45'
                    }`}
                  >
                    <p className="text-xs font-bold text-navy-900 dark:text-slate-100">
                      {info.label}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {info.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Preset & Rentang Batas Nilai */}
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-navy-800 dark:text-slate-200">
                {kktpApproach === 'deskripsi'
                  ? 'Batas Ketuntasan & Daftar Kriteria TP'
                  : 'Rentang Batas Nilai KKTP Sekolah (0–100)'}
              </label>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIntervalRanges({ tier1Max: 40, tier2Max: 65, tier3Max: 85 });
                    setWeights({ ...PPA_2025_DEFAULT_WEIGHTS });
                  }}
                  className="px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-300 bg-amber-500/12 dark:bg-amber-400/15 hover:bg-amber-500/20 rounded-md whitespace-nowrap"
                >
                  Preset Bawaan (0–40 / 41–65 / 66–85 / 86–100)
                </button>
                <button
                  type="button"
                  onClick={() => setIntervalRanges({ tier1Max: 40, tier2Max: 60, tier3Max: 80 })}
                  className="px-2.5 py-1 text-[11px] font-medium text-navy-700 dark:text-slate-300 glass-input border rounded-md whitespace-nowrap"
                >
                  Ambang 61
                </button>
                <button
                  type="button"
                  onClick={() => setIntervalRanges({ tier1Max: 40, tier2Max: 74, tier3Max: 85 })}
                  className="px-2.5 py-1 text-[11px] font-medium text-navy-700 dark:text-slate-300 glass-input border rounded-md whitespace-nowrap"
                >
                  Ambang 75
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {kktpApproach === 'rubrik'
                    ? 'Batas Atas Baru Berkembang'
                    : 'Batas Atas Interval 1 (Perlu Bimbingan)'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={96}
                  value={intervalRanges.tier1Max}
                  onChange={(e) =>
                    setIntervalRanges((p) => ({ ...p, tier1Max: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-1.5 text-sm glass-input border border-slate-300/55 dark:border-slate-700/55 rounded-lg tabular-nums"
                />
                <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                  Rentang: 0–{safeRanges.tier1Max}
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {kktpApproach === 'deskripsi'
                    ? 'Batas Atas Belum Tercapai'
                    : kktpApproach === 'rubrik'
                    ? 'Batas Atas Layak (Belum Tercapai)'
                    : 'Batas Atas Interval 2 (Berkembang)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={97}
                  value={intervalRanges.tier2Max}
                  onChange={(e) =>
                    setIntervalRanges((p) => ({ ...p, tier2Max: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-1.5 text-sm glass-input border border-slate-300/55 dark:border-slate-700/55 rounded-lg tabular-nums"
                />
                <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                  Ambang Ketuntasan (KKTP): {effectiveKkm}
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {kktpApproach === 'rubrik'
                    ? 'Batas Atas Cakap'
                    : 'Batas Atas Interval 3 (Tuntas)'}
                </label>
                <input
                  type="number"
                  min={2}
                  max={99}
                  value={intervalRanges.tier3Max}
                  onChange={(e) =>
                    setIntervalRanges((p) => ({ ...p, tier3Max: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-1.5 text-sm glass-input border border-slate-300/55 dark:border-slate-700/55 rounded-lg tabular-nums"
                />
                <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                  Rentang Tertinggi: {safeRanges.tier3Max + 1}–100
                </p>
              </div>
            </div>

            {kktpApproach === 'deskripsi' && (
              <div>
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                  Daftar Kriteria Tujuan Pembelajaran (opsional, 1 kriteria per baris, maks. 10)
                </label>
                <textarea
                  rows={3}
                  value={criteriaText}
                  onChange={(e) => setCriteriaText(e.target.value)}
                  placeholder={'Contoh:\nMampu menentukan determinan matriks ordo 2x2 dengan tepat\nMampu menyelesaikan masalah kontekstual menggunakan invers matriks'}
                  className="w-full px-3 py-2 text-xs glass-input border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowConfig(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300/55 dark:border-slate-700/55 text-navy-700 dark:text-slate-200 rounded-lg hover:bg-white/60 dark:hover:bg-slate-800/50"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs btn-gold font-semibold rounded-lg"
            >
              Simpan &amp; Hitung Ulang
            </button>
          </div>
        </form>
      )}

      {/* Form Tambah Instrumen Asesmen */}
      {showNewAssess && (
        <form onSubmit={handleCreateAssessment} className="no-print glass-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
              Tambah Instrumen Asesmen Baru
            </h2>
            <button
              type="button"
              onClick={() => setShowNewAssess(false)}
              className="p-1 text-slate-400 hover:text-navy-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                Judul Asesmen *
              </label>
              <input
                type="text"
                required
                maxLength={160}
                placeholder="Contoh: Formatif 1 Turunan Fungsi Aljabar"
                value={assessTitle}
                onChange={(e) => setAssessTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300/55 dark:border-slate-700/55 glass-input text-navy-900 dark:text-slate-100 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                Tanggal Pelaksanaan *
              </label>
              <input
                type="date"
                required
                value={assessDate}
                onChange={(e) => setAssessDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300/55 dark:border-slate-700/55 glass-input text-navy-900 dark:text-slate-100 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                Jenis Asesmen (PPA 2025) *
              </label>
              <select
                value={assessCategory}
                onChange={(e) => handleAssessCategoryChange(e.target.value as GradeCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-300/55 dark:border-slate-700/55 rounded-lg glass-input text-navy-900 dark:text-slate-100"
              >
                {PPA_CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {PPA_GRADE_CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                <strong className="text-navy-700 dark:text-slate-300">
                  {PPA_ASSESSMENT_SPEC_BY_CATEGORY[assessCategory].functionTag}:
                </strong>{' '}
                {PPA_ASSESSMENT_SPEC_BY_CATEGORY[assessCategory].hint}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                Lingkup Materi
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.MATERIAL_SCOPE_MAX}
                placeholder="Contoh: Matriks Ordo 2×2 & Invers"
                value={assessScope}
                onChange={(e) => setAssessScope(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300/55 dark:border-slate-700/55 glass-input text-navy-900 dark:text-slate-100 rounded-lg"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300">
                  Teknik Asesmen
                </label>
                {customTechnique && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomTechnique(false);
                      setAssessTechnique(PPA_ASSESSMENT_SPEC_BY_CATEGORY[assessCategory].techniques[0]);
                    }}
                    className="text-[10px] text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    Pilih rekomendasi
                  </button>
                )}
              </div>
              {customTechnique ? (
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.TECHNIQUE_MAX}
                  placeholder="Tulis teknik asesmen..."
                  value={assessTechnique}
                  onChange={(e) => setAssessTechnique(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300/55 dark:border-slate-700/55 glass-input text-navy-900 dark:text-slate-100 rounded-lg"
                />
              ) : (
                <select
                  aria-label="Teknik Asesmen"
                  value={assessTechnique}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setCustomTechnique(true);
                      setAssessTechnique('');
                    } else {
                      setAssessTechnique(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300/55 dark:border-slate-700/55 rounded-lg glass-input text-navy-900 dark:text-slate-100"
                >
                  {PPA_ASSESSMENT_SPEC_BY_CATEGORY[assessCategory].techniques.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                  <option value="__custom__">+ Lainnya (ketik manual)...</option>
                </select>
              )}
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300">
                  Instrumen Asesmen
                </label>
                {customInstrument && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomInstrument(false);
                      setAssessInstrument(PPA_ASSESSMENT_SPEC_BY_CATEGORY[assessCategory].instruments[0]);
                    }}
                    className="text-[10px] text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    Pilih rekomendasi
                  </button>
                )}
              </div>
              {customInstrument ? (
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.INSTRUMENT_MAX}
                  placeholder="Tulis instrumen asesmen..."
                  value={assessInstrument}
                  onChange={(e) => setAssessInstrument(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300/55 dark:border-slate-700/55 glass-input text-navy-900 dark:text-slate-100 rounded-lg"
                />
              ) : (
                <select
                  aria-label="Instrumen Asesmen"
                  value={assessInstrument}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setCustomInstrument(true);
                      setAssessInstrument('');
                    } else {
                      setAssessInstrument(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300/55 dark:border-slate-700/55 rounded-lg glass-input text-navy-900 dark:text-slate-100"
                >
                  {PPA_ASSESSMENT_SPEC_BY_CATEGORY[assessCategory].instruments.map((ins) => (
                    <option key={ins} value={ins}>
                      {ins}
                    </option>
                  ))}
                  <option value="__custom__">+ Lainnya (ketik manual)...</option>
                </select>
              )}
            </div>

            <div className="flex items-end justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewAssess(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-300/55 dark:border-slate-700/55 text-navy-700 dark:text-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs btn-gold font-semibold rounded-lg whitespace-nowrap"
              >
                Buat Instrumen
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Input Nilai & Umpan Balik Per Instrumen */}
      {assessments.length > 0 && (
        <div className="no-print glass-panel rounded-xl p-6 space-y-4">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                    categoryFilter === 'all'
                      ? 'glass-btn-dark'
                      : 'glass-input border text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Semua ({assessments.length})
                </button>
                {PPA_CATEGORY_ORDER.map((cat) => {
                  const cnt = assessments.filter((a) => normalizeGradeCategory(a.category) === cat).length;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                        categoryFilter === cat
                          ? 'btn-gold font-semibold'
                          : 'glass-input border text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {PPA_GRADE_CATEGORY_META[cat].shortLabel} ({cnt})
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleExportInstrumentsListExcel}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium glass-input border text-navy-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel Daftar Instrumen</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <select
                  aria-label="Pilih Instrumen Asesmen"
                  value={selectedAssessmentId}
                  onChange={(e) => setSelectedAssessmentId(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300/55 dark:border-slate-700/55 rounded-lg glass-input text-navy-900 dark:text-slate-100 font-medium max-w-full"
                >
                  {(filteredAssessments.length > 0 ? filteredAssessments : assessments).map((ass) => (
                    <option key={ass.id} value={ass.id}>
                      [{PPA_GRADE_CATEGORY_META[normalizeGradeCategory(ass.category)].shortLabel}] {ass.title} ({ass.date})
                    </option>
                  ))}
                </select>
                {activeAssessment && (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditAssessment(activeAssessment)}
                      aria-label="Ubah instrumen asesmen"
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium border border-slate-300/55 dark:border-slate-700/55 text-navy-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Ubah Instrumen</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportActiveAssessmentExcel}
                      aria-label="Ekspor Excel instrumen ini"
                      title="Ekspor Excel instrumen aktif"
                      className="p-2 border border-slate-300/55 dark:border-slate-700/55 text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingAssess(activeAssessment)}
                      aria-label="Hapus instrumen asesmen"
                      className="p-2 border border-slate-300/55 dark:border-slate-700/55 text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={handleSaveScores}
                className="px-4 py-2 glass-btn-dark text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
              >
                {saving ? 'Menyimpan...' : 'Simpan Nilai & Hitung Akhir'}
              </button>
            </div>

            {activeAssessment && (
              <div className="px-3.5 py-2.5 rounded-lg glass-subtle border border-slate-300/45 dark:border-slate-700/45 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Jenis: </span>
                  <span className="font-semibold text-navy-800 dark:text-slate-100">
                    {getStoredCategoryLabel(activeAssessment.category)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Lingkup Materi: </span>
                  <span className="font-medium text-navy-800 dark:text-slate-100">
                    {activeAssessment.materialScope || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Teknik: </span>
                  <span className="font-medium text-navy-800 dark:text-slate-100">
                    {activeAssessment.technique || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Instrumen: </span>
                  <span className="font-medium text-navy-800 dark:text-slate-100">
                    {activeAssessment.instrument || '—'}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="overflow-x-auto border border-slate-300/45 dark:border-slate-700/45 rounded-lg">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 w-12">No</th>
                  <th className="py-2.5 px-3 min-w-[150px]">Nama Murid</th>
                  {kktpApproach === 'rubrik' && (
                    <th className="py-2.5 px-3 w-44">Rubrik 4 Tingkat</th>
                  )}
                  {kktpApproach === 'deskripsi' && (
                    <th className="py-2.5 px-3 w-40">Status Kriteria</th>
                  )}
                  <th className="py-2.5 px-3 w-28 text-right">Skor (0-100)</th>
                  <th className="py-2.5 px-3 w-36">Capaian KKTP</th>
                  <th className="py-2.5 px-3 min-w-[220px]">Umpan Balik / Tindak Lanjut</th>
                  <th className="py-2.5 px-3 w-12 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                {students.map((st) => {
                  const hasSavedScore = scoresMap[selectedAssessmentId]?.[st.uid] !== undefined;
                  const draftVal = draftScores[st.uid];
                  const draftCrit = draftCriteria[st.uid];
                  const draftTier =
                    draftVal !== undefined && !Number.isNaN(draftVal)
                      ? evaluateKktpResult(draftVal, kktpApproach, effectiveKkm, safeRanges, draftCrit)
                      : kktpApproach === 'deskripsi' && typeof draftCrit === 'boolean'
                      ? evaluateKktpResult(0, 'deskripsi', effectiveKkm, safeRanges, draftCrit)
                      : null;

                  return (
                    <tr key={st.uid} className="hover:bg-white/45 dark:hover:bg-slate-800/35">
                      <td className="py-2 px-3 tabular-nums text-xs text-slate-500 dark:text-slate-400">
                        {st.absenNumber}
                      </td>
                      <td className="py-2 px-3 text-xs font-medium text-navy-800 dark:text-slate-200">
                        {st.displayName}
                      </td>

                      {kktpApproach === 'rubrik' && (
                        <td className="py-2 px-3">
                          <select
                            aria-label={`Tingkat rubrik ${st.displayName}`}
                            value={draftTier?.id || ''}
                            onChange={(e) => {
                              const picked = activeTiers.find((t) => t.id === e.target.value);
                              if (picked) {
                                setDraftScores((p) => ({
                                  ...p,
                                  [st.uid]: picked.representativeScore,
                                }));
                              }
                            }}
                            className="w-full px-2 py-1 text-xs glass-input border border-slate-300/55 dark:border-slate-700/55 rounded-md"
                          >
                            <option value="">Pilih tingkat...</option>
                            {activeTiers.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label} ({t.rangeLabel})
                              </option>
                            ))}
                          </select>
                        </td>
                      )}

                      {kktpApproach === 'deskripsi' && (
                        <td className="py-2 px-3">
                          <select
                            aria-label={`Status kriteria ${st.displayName}`}
                            value={
                              typeof draftCrit === 'boolean'
                                ? draftCrit
                                  ? 'tercapai'
                                  : 'belum'
                                : draftTier
                                ? draftTier.isAchieved
                                  ? 'tercapai'
                                  : 'belum'
                                : ''
                            }
                            onChange={(e) => {
                              const achieved = e.target.value === 'tercapai';
                              setDraftCriteria((p) => ({ ...p, [st.uid]: achieved }));
                              if (draftScores[st.uid] === undefined || Number.isNaN(draftScores[st.uid])) {
                                setDraftScores((p) => ({
                                  ...p,
                                  [st.uid]: achieved
                                    ? activeTiers[1].representativeScore
                                    : activeTiers[0].representativeScore,
                                }));
                              }
                            }}
                            className="w-full px-2 py-1 text-xs glass-input border border-slate-300/55 dark:border-slate-700/55 rounded-md"
                          >
                            <option value="">Pilih status...</option>
                            <option value="tercapai">Tercapai</option>
                            <option value="belum">Belum Tercapai</option>
                          </select>
                        </td>
                      )}

                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          value={draftScores[st.uid] ?? ''}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            setDraftScores((p) => ({ ...p, [st.uid]: num }));
                            if (kktpApproach === 'deskripsi') {
                              setDraftCriteria((p) => ({ ...p, [st.uid]: num >= effectiveKkm }));
                            }
                          }}
                          placeholder="0-100"
                          className="w-24 px-2.5 py-1 text-xs text-right font-mono glass-input border border-slate-300/55 dark:border-slate-700/55 text-navy-900 dark:text-slate-100 rounded-md tabular-nums"
                        />
                      </td>
                      <td className="py-2 px-3 text-[11px] font-medium whitespace-nowrap">
                        {draftTier ? (
                          <span className={draftTier.textClass}>{draftTier.label}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          maxLength={FIELD_LIMITS.FEEDBACK_MAX}
                          value={draftNotes[st.uid] ?? ''}
                          onChange={(e) =>
                            setDraftNotes((p) => ({ ...p, [st.uid]: e.target.value }))
                          }
                          placeholder="Umpan balik / rencana tindak lanjut..."
                          className="w-full px-2.5 py-1 text-xs glass-input border border-slate-300/55 dark:border-slate-700/55 text-navy-900 dark:text-slate-100 rounded-md"
                        />
                      </td>
                      <td className="py-2 px-3 text-right">
                        {hasSavedScore && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleDeleteStudentScore(st)}
                            aria-label={`Hapus nilai ${st.displayName}`}
                            className="p-1 text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Acuan Resmi PPA Edisi Revisi 2025 */}
      <Ppa2025ReferencePanel
        threshold={effectiveKkm}
        approach={kktpApproach}
        intervalRanges={safeRanges}
        criteria={parsedCriteria}
      />

      {/* Rekapitulasi Capaian Belajar (Bobot Sumatif PPA 2025) */}
      <div className="space-y-3">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            KKTP ({approachLabel}): Ambang {effectiveKkm} · Bobot Sumatif: LM {weights.pts}% / AS {weights.pas}% (Awal &amp; Formatif non-bobot)
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-navy-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-navy-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel Rekap</span>
            </button>
            <button
              type="button"
              disabled={students.length === 0}
              onClick={() =>
                exportClassGradeRecapPDF({
                  className: activeClassName,
                  students,
                  finalGrades,
                  kktpApproach,
                  kkm: effectiveKkm,
                  intervalRanges: safeRanges,
                  semester: config?.semester || academicSettings.activeSemester,
                  academicYear: config?.academicYear || academicSettings.academicYear,
                  appName,
                  teacherName: mathTeacher.name,
                  teacherNip: mathTeacher.nip,
                  weightLm: weights.pts,
                  weightAs: weights.pas,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-btn-dark rounded-lg disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Unduh PDF</span>
            </button>
            <button
              type="button"
              disabled={students.length === 0}
              onClick={printReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-navy-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/50 rounded-lg disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak</span>
            </button>
          </div>
        </div>

        <PrintHeaderBlock
          title="Rekapitulasi Nilai Siswa"
          subtitle={`Mata Pelajaran: Matematika · Kelas ${activeClassName} · Semester ${config?.semester || academicSettings.activeSemester} · TA ${config?.academicYear || academicSettings.academicYear}`}
          metaLine={`Pendekatan KKTP: ${approachLabel} (Ambang ${effectiveKkm}) · Bobot Sumatif: LM ${weights.pts}% / AS ${weights.pas}%`}
        />

        <div className="glass-panel rounded-xl overflow-hidden print:border-0 print:rounded-none">
          <div className="no-print px-6 py-4 border-b border-slate-300/45 dark:border-slate-700/45 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
              Rekap Capaian Belajar (PPA 2025) — {activeClassName}
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Pendekatan: {approachLabel} · BSKAP Kemendikdasmen RI
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">No</th>
                  <th className="py-3 px-4 min-w-[150px]">Nama Murid</th>
                  <th className="py-3 px-2.5 text-right">Awal</th>
                  <th className="py-3 px-2.5 text-right">Formatif</th>
                  <th className="py-3 px-2.5 text-right">Sum. LM</th>
                  <th className="py-3 px-2.5 text-right">Sum. AS</th>
                  <th className="py-3 px-3 text-right">Akhir</th>
                  <th className="py-3 px-4 min-w-[150px]">Capaian KKTP</th>
                  <th className="py-3 px-4 min-w-[260px]">Umpan Balik / Tindak Lanjut &amp; Deskripsi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                {students.map((st) => {
                  const fg = finalMap.get(st.uid);
                  const norm = normalizeAveragesForDisplay(fg?.averages);
                  const finalVal = fg?.finalScore ?? 0;
                  const tier = evaluateKktpResult(finalVal, kktpApproach, effectiveKkm, safeRanges);
                  const desc = generateCompetencyDescription(
                    fg?.averages,
                    finalVal,
                    effectiveKkm,
                    kktpApproach,
                    safeRanges
                  );
                  return (
                    <tr
                      key={st.uid}
                      className="hover:bg-white/45 dark:hover:bg-slate-800/40 align-top"
                    >
                      <td className="py-3 px-4 tabular-nums text-slate-500 dark:text-slate-400">
                        {st.absenNumber}
                      </td>
                      <td className="py-3 px-4 font-medium text-navy-900 dark:text-slate-100">
                        {st.displayName}
                      </td>
                      <td className="py-3 px-2.5 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {norm.awal || '—'}
                      </td>
                      <td className="py-3 px-2.5 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {norm.formatif || '—'}
                      </td>
                      <td className="py-3 px-2.5 text-right tabular-nums text-navy-700 dark:text-slate-200">
                        {norm.pts}
                      </td>
                      <td className="py-3 px-2.5 text-right tabular-nums text-navy-700 dark:text-slate-200">
                        {norm.pas}
                      </td>
                      <td
                        className={`py-3 px-3 text-right tabular-nums font-bold ${
                          tier.isAchieved ? 'text-navy-900 dark:text-slate-100' : tier.textClass
                        }`}
                      >
                        {finalVal}
                      </td>
                      <td className="py-3 px-4 space-y-0.5">
                        <p className={`text-xs font-semibold ${tier.textClass}`}>{tier.label}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {kktpApproach === 'deskripsi'
                            ? `Ambang ${effectiveKkm}`
                            : `${tier.learningStage} · ${tier.rangeLabel}`}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed space-y-1.5">
                        <p>{desc}</p>
                        {fg?.teacherFeedback && (
                          <p className="px-2.5 py-1.5 rounded-md bg-amber-500/10 dark:bg-amber-400/12 text-amber-950 dark:text-amber-200">
                            <strong>Catatan Guru:</strong> {fg.teacherFeedback}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setEditingFeedbackFor({
                              studentUid: st.uid,
                              studentName: st.displayName,
                              text: fg?.teacherFeedback || '',
                            })
                          }
                          className="no-print inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:underline"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>{fg?.teacherFeedback ? 'Ubah Umpan Balik' : 'Tulis Umpan Balik / Tindak Lanjut'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <PrintSignatureBlock
          teacherName={mathTeacher.name}
          teacherNip={mathTeacher.nip}
          leftNote="Acuan: Panduan Pembelajaran dan Asesmen (PPA) Edisi Revisi 2025 — BSKAP Kemendikdasmen RI."
        />
      </div>

      {/* Modal Ubah Instrumen Asesmen */}
      {editingAssess && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 glass-scrim"
        >
          <form
            onSubmit={handleUpdateAssessment}
            className="w-full max-w-lg glass-modal rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
                Ubah Instrumen Asesmen
              </h3>
              <button
                type="button"
                onClick={() => setEditingAssess(null)}
                className="p-1 text-slate-400 hover:text-navy-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                  Judul Asesmen *
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={editAssessTitle}
                  onChange={(e) => setEditAssessTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                    Jenis Asesmen *
                  </label>
                  <select
                    value={editAssessCategory}
                    onChange={(e) => handleEditAssessCategoryChange(e.target.value as GradeCategory)}
                    className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                  >
                    {PPA_CATEGORY_ORDER.map((cat) => (
                      <option key={cat} value={cat}>
                        {PPA_GRADE_CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                    Tanggal Pelaksanaan *
                  </label>
                  <input
                    type="date"
                    required
                    value={editAssessDate}
                    onChange={(e) => setEditAssessDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                  />
                </div>
              </div>

              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug -mt-1">
                <strong className="text-navy-700 dark:text-slate-300">
                  {PPA_ASSESSMENT_SPEC_BY_CATEGORY[editAssessCategory].functionTag}:
                </strong>{' '}
                {PPA_ASSESSMENT_SPEC_BY_CATEGORY[editAssessCategory].hint}
              </p>

              <div>
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                  Lingkup Materi
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.MATERIAL_SCOPE_MAX}
                  value={editAssessScope}
                  onChange={(e) => setEditAssessScope(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-navy-700 dark:text-slate-300">
                      Teknik Asesmen
                    </label>
                    {editCustomTechnique && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditCustomTechnique(false);
                          setEditAssessTechnique(
                            PPA_ASSESSMENT_SPEC_BY_CATEGORY[editAssessCategory].techniques[0]
                          );
                        }}
                        className="text-[10px] text-amber-700 dark:text-amber-400 hover:underline"
                      >
                        Pilih rekomendasi
                      </button>
                    )}
                  </div>
                  {editCustomTechnique ? (
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.TECHNIQUE_MAX}
                      value={editAssessTechnique}
                      onChange={(e) => setEditAssessTechnique(e.target.value)}
                      className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                    />
                  ) : (
                    <select
                      aria-label="Edit Teknik Asesmen"
                      value={editAssessTechnique}
                      onChange={(e) => {
                        if (e.target.value === '__custom__') {
                          setEditCustomTechnique(true);
                          setEditAssessTechnique('');
                        } else {
                          setEditAssessTechnique(e.target.value);
                        }
                      }}
                      className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                    >
                      {PPA_ASSESSMENT_SPEC_BY_CATEGORY[editAssessCategory].techniques.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                      <option value="__custom__">+ Lainnya (ketik manual)...</option>
                    </select>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-navy-700 dark:text-slate-300">
                      Instrumen Asesmen
                    </label>
                    {editCustomInstrument && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditCustomInstrument(false);
                          setEditAssessInstrument(
                            PPA_ASSESSMENT_SPEC_BY_CATEGORY[editAssessCategory].instruments[0]
                          );
                        }}
                        className="text-[10px] text-amber-700 dark:text-amber-400 hover:underline"
                      >
                        Pilih rekomendasi
                      </button>
                    )}
                  </div>
                  {editCustomInstrument ? (
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.INSTRUMENT_MAX}
                      value={editAssessInstrument}
                      onChange={(e) => setEditAssessInstrument(e.target.value)}
                      className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                    />
                  ) : (
                    <select
                      aria-label="Edit Instrumen Asesmen"
                      value={editAssessInstrument}
                      onChange={(e) => {
                        if (e.target.value === '__custom__') {
                          setEditCustomInstrument(true);
                          setEditAssessInstrument('');
                        } else {
                          setEditAssessInstrument(e.target.value);
                        }
                      }}
                      className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                    >
                      {PPA_ASSESSMENT_SPEC_BY_CATEGORY[editAssessCategory].instruments.map((ins) => (
                        <option key={ins} value={ins}>
                          {ins}
                        </option>
                      ))}
                      <option value="__custom__">+ Lainnya (ketik manual)...</option>
                    </select>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingAssess(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-300/55 dark:border-slate-700/55 text-navy-700 dark:text-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs btn-gold font-semibold rounded-lg"
              >
                {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Umpan Balik / Tindak Lanjut Guru */}
      {editingFeedbackFor && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 glass-scrim"
        >
          <form
            onSubmit={handleSaveStudentFeedback}
            className="w-full max-w-md glass-modal rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
                Umpan Balik — {editingFeedbackFor.studentName}
              </h3>
              <button
                type="button"
                onClick={() => setEditingFeedbackFor(null)}
                className="p-1 text-slate-400 hover:text-navy-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                Umpan Balik / Rencana Tindak Lanjut Guru (maks. 500 karakter)
              </label>
              <textarea
                rows={4}
                maxLength={FIELD_LIMITS.FEEDBACK_MAX}
                value={editingFeedbackFor.text}
                onChange={(e) =>
                  setEditingFeedbackFor((prev) => (prev ? { ...prev, text: e.target.value } : null))
                }
                placeholder="Contoh: Sudah menguasai operasi matriks dasar; perlu pendampingan tambahan pada soal kontekstual invers matriks."
                className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingFeedbackFor(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-300/55 dark:border-slate-700/55 text-navy-700 dark:text-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs btn-gold font-semibold rounded-lg"
              >
                {saving ? 'Menyimpan...' : 'Simpan Umpan Balik'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingAssess)}
        busy={deleting}
        title={deletingAssess ? `Hapus "${deletingAssess.title}"?` : ''}
        description="Seluruh nilai dan umpan balik murid pada instrumen ini akan dihapus dan Nilai Akhir kelas akan dikalkulasi ulang."
        onCancel={() => setDeletingAssess(null)}
        onConfirm={handleConfirmDeleteAssessment}
      />
    </div>
  );
}
