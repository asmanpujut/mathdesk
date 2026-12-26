import {
  doc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export async function seedSampleMathData(adminUid: string): Promise<void> {
  const classId = 'kelas_xi_ipa_1';
  const today = new Date().toISOString().slice(0, 10);

  try {
    // 1. Sample Classroom
    await setDoc(doc(db, 'classes', classId), {
      name: 'XI IPA 1',
      gradeLevel: '11',
      academicYear: '2026/2027',
      waliKelasUid: null,
      waliKelasName: 'Belum ditetapkan',
      studentCount: 3,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 2. Sample Students inside class
    const sampleStudents = [
      { uid: 'demo_siswa_1', displayName: 'Alya Putri Ramadhani', nis: '20261101', absenNumber: 1 },
      { uid: 'demo_siswa_2', displayName: 'Bagas Pratama Wijaya', nis: '20261102', absenNumber: 2 },
      { uid: 'demo_siswa_3', displayName: 'Citra Lestari Kusuma', nis: '20261103', absenNumber: 3 },
    ];

    for (const st of sampleStudents) {
      await setDoc(doc(db, 'classes', classId, 'students', st.uid), st);
    }

    // 3. Sample Attendance Session & Records
    const sessionId = `absen_${classId}_1`;
    await setDoc(doc(db, 'attendance_sessions', sessionId), {
      classId,
      className: 'XI IPA 1',
      date: today,
      meetingNumber: 1,
      topicSummary: 'Determinan & Invers Matriks Ordo 2x2',
      summary: { hadir: 2, sakit: 1, izin: 0, alpa: 0 },
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const sampleStatuses = [
      { student: sampleStudents[0], status: 'Hadir', note: '' },
      { student: sampleStudents[1], status: 'Hadir', note: '' },
      { student: sampleStudents[2], status: 'Sakit', note: 'Surat keterangan dokter' },
    ] as const;

    for (const row of sampleStatuses) {
      await setDoc(doc(db, 'attendance_sessions', sessionId, 'records', row.student.uid), {
        sessionId,
        studentUid: row.student.uid,
        studentName: row.student.displayName,
        classId,
        date: today,
        meetingNumber: 1,
        status: row.status,
        note: row.note,
        updatedAt: serverTimestamp(),
      });
    }

    // 4. Sample Learning Journal with KaTeX formulas
    await setDoc(doc(db, 'learning_journals', `jurnal_${classId}_1`), {
      classId,
      className: 'XI IPA 1',
      date: today,
      lessonHours: '1 - 2',
      topic: 'Determinan Matriks $A = \\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}$',
      learningMethod: 'Problem Based Learning',
      materialSummary:
        'Siswa mempelajari rumus determinan $\\det(A) = ad - bc$ serta syarat matriks memiliki invers yaitu $\\det(A) \\neq 0$, dengan $A^{-1} = \\frac{1}{ad-bc}\\begin{pmatrix} d & -b \\\\ -c & a \\end{pmatrix}$.',
      classNotes: 'Sebagian besar siswa sudah memahami konsep determinan ordo 2x2 dengan baik.',
      attachments: [
        {
          title: 'Modul Ringkas Matriks (Contoh Referensi)',
          url: 'https://www.khanacademy.org/math/precalculus/x9e81a4f98389efdf:matrices',
          type: 'link',
        },
      ],
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 5. Grade Config & Sample Assessment (PPA Edisi Revisi 2025)
    await setDoc(doc(db, 'grade_configs', classId), {
      classId,
      academicYear: '2026/2027',
      semester: 'Ganjil',
      weights: { tugas: 0, kuis: 0, pts: 60, pas: 40 },
      kkm: 66,
      kktpApproach: 'interval',
      intervalRanges: { tier1Max: 40, tier2Max: 65, tier3Max: 85 },
      kktpCriteria: [],
      updatedAt: serverTimestamp(),
    });

    const assessId = `assess_${classId}_sumatiflm1`;
    await setDoc(doc(db, 'grade_assessments', assessId), {
      classId,
      title: 'Sumatif Lingkup Materi 1: Determinan Matriks',
      category: 'pts',
      maxScore: 100,
      date: today,
      materialScope: 'Determinan & Invers Matriks Ordo 2x2',
      technique: 'Tes Tertulis',
      instrument: 'Soal Pilihan Ganda & Uraian',
      createdBy: adminUid,
      createdAt: serverTimestamp(),
    });

    const demoScores = [
      { uid: sampleStudents[0].uid, name: sampleStudents[0].displayName, score: 92, note: 'Sangat baik dalam pemecahan masalah matriks.' },
      { uid: sampleStudents[1].uid, name: sampleStudents[1].displayName, score: 78, note: 'Sudah tuntas; latih kembali soal kontekstual invers.' },
      { uid: sampleStudents[2].uid, name: sampleStudents[2].displayName, score: 58, note: 'Remedial pada langkah mencari determinan ordo 2x2.' },
    ];
    for (const sc of demoScores) {
      await setDoc(doc(db, 'grade_assessments', assessId, 'scores', sc.uid), {
        assessmentId: assessId,
        studentUid: sc.uid,
        studentName: sc.name,
        classId,
        category: 'pts',
        score: sc.score,
        criteriaAchieved: sc.score >= 66,
        note: sc.note,
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'final_grades', `${classId}_${sc.uid}`), {
        classId,
        studentUid: sc.uid,
        studentName: sc.name,
        averages: { awal: 0, formatif: 0, pts: sc.score, pas: 0 },
        finalScore: Math.round(sc.score * 0.6 * 100) / 100,
        predicate: sc.score >= 86 ? 'A' : sc.score >= 66 ? 'B' : sc.score >= 41 ? 'C' : 'D',
        teacherFeedback: sc.note,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedSampleMathData');
  }
}
