import type { Timestamp } from 'firebase/firestore';

export type UserRole =
  | 'admin'
  | 'siswa'
  | 'wali_kelas'
  | 'kepala_sekolah'
  | 'waka_kurikulum';

export function isLeadershipRole(role: UserRole | null | undefined): boolean {
  return role === 'kepala_sekolah' || role === 'waka_kurikulum';
}

export type AttendanceStatus = 'Hadir' | 'Sakit' | 'Izin' | 'Alpa';
export type GradeCategory = 'awal' | 'formatif' | 'pts' | 'pas';
export type StoredGradeCategory = GradeCategory | 'tugas' | 'kuis' | 'ujianOnline';
export type KktpApproach = 'interval' | 'rubrik' | 'deskripsi';

export interface KktpIntervalRanges {
  tier1Max: number; // default 40 -> 0–40
  tier2Max: number; // default 65 -> 41–65
  tier3Max: number; // default 85 -> 66–85 (dan 86–100)
}

export const FIELD_LIMITS = {
  DISPLAY_NAME_MAX: 120,
  EMAIL_MAX: 200,
  IDENTITY_NUMBER_MAX: 40,
  CLASS_NAME_MAX: 80,
  TOPIC_MAX: 500,
  SUMMARY_MAX: 4000,
  NOTES_MAX: 2000,
  DETAIL_MAX: 300,
  APP_NAME_MAX: 60,
  LOGO_URL_MAX: 500,
  PHOTO_URL_MAX: 500,
  ASSESSMENT_TITLE_MAX: 160,
  ASSESSMENT_DESC_MAX: 1000,
  ASSESSMENT_URL_MAX: 500,
  ADMIN_DOC_TITLE_MAX: 160,
  ADMIN_DOC_DESC_MAX: 1000,
  ADMIN_DOC_URL_MAX: 500,
  MATERIAL_SCOPE_MAX: 240,
  TECHNIQUE_MAX: 120,
  INSTRUMENT_MAX: 240,
  FEEDBACK_MAX: 500,
} as const;

export interface UserProfile {
  uid: string;
  username?: string;
  displayName: string;
  email: string;
  role: UserRole;
  classId: string | null;
  identityNumber?: string;
  photoUrl?: string;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserInvite {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  classId: string | null;
  identityNumber?: string;
  createdAt?: Timestamp;
}

export interface Classroom {
  id: string;
  name: string;
  gradeLevel: '7' | '8' | '9' | '10' | '11' | '12';
  academicYear: string;
  waliKelasUid?: string | null;
  waliKelasName?: string;
  studentCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ClassStudent {
  uid: string;
  displayName: string;
  nis?: string;
  absenNumber: number;
}

export interface AttendanceSummary {
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
}

export interface AttendanceSession {
  id: string;
  classId: string;
  className: string;
  date: string;
  meetingNumber: number;
  topicSummary?: string;
  summary: AttendanceSummary;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AttendanceRecord {
  id?: string;
  sessionId: string;
  studentUid: string;
  studentName: string;
  classId: string;
  date: string;
  meetingNumber?: number;
  status: AttendanceStatus;
  note?: string;
  updatedAt?: Timestamp;
}

export interface JournalAttachment {
  title: string;
  url: string;
  type: 'link' | 'pdf' | 'video';
}

export interface LearningJournal {
  id: string;
  classId: string;
  className: string;
  date: string;
  lessonHours: string;
  topic: string;
  learningMethod: string;
  materialSummary?: string;
  classNotes?: string;
  attachments?: JournalAttachment[];
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GradeWeights {
  tugas?: number;
  kuis?: number;
  pts: number;
  pas: number;
}

export interface GradeConfig {
  classId: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  weights: GradeWeights;
  kkm: number;
  kktpApproach?: KktpApproach;
  intervalRanges?: KktpIntervalRanges;
  kktpCriteria?: string[];
  updatedAt?: Timestamp;
}

export interface GradeAssessment {
  id: string;
  classId: string;
  title: string;
  category: StoredGradeCategory;
  maxScore: number;
  date: string;
  materialScope?: string;
  technique?: string;
  instrument?: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface AssessmentScore {
  assessmentId: string;
  studentUid: string;
  studentName: string;
  classId: string;
  category: StoredGradeCategory;
  score: number;
  criteriaAchieved?: boolean;
  note?: string;
  updatedAt?: Timestamp;
}

export interface FinalGrade {
  id: string;
  classId: string;
  studentUid: string;
  studentName: string;
  averages: Partial<Record<StoredGradeCategory, number>>;
  finalScore: number;
  predicate: 'A' | 'B' | 'C' | 'D';
  teacherFeedback?: string;
  updatedAt?: Timestamp;
}

export type SemesterType = 'Ganjil' | 'Genap';

export interface AcademicSettings {
  activeSemester: SemesterType;
  academicYear: string;
  teacherName?: string;
  teacherNip?: string;
  updatedBy?: string;
  updatedAt?: Timestamp;
}

export interface AppIdentity {
  appName: string;
  logoUrl: string;
  updatedBy?: string;
  updatedAt?: Timestamp;
}

export type AssessmentCategory = 'Tugas' | 'UH' | 'PTS' | 'PAS' | 'Latihan';

export interface StudentAssessment {
  id: string;
  title: string;
  description?: string;
  category: AssessmentCategory;
  url: string;
  classIds: string[];
  dueDate?: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StudentAssessmentProgress {
  assessmentId: string;
  studentUid: string;
  studentName: string;
  classId: string;
  status: 'opened' | 'completed';
  openCount: number;
  lastOpenedAt?: Timestamp | null;
  completedAt?: Timestamp | null;
  updatedAt?: Timestamp;
}

export type AdminDocumentActiveCategory =
  | 'CP dan TP'
  | 'ATP'
  | 'Prota'
  | 'Prosem'
  | 'Modul Ajar'
  | 'Buku Teks'
  | 'Lain-lain';

export type AdminDocumentCategory =
  | AdminDocumentActiveCategory
  | 'CP, TP, dan ATP'
  | 'Prota dan Prosem';

export function normalizeDocumentCategory(value: AdminDocumentCategory): AdminDocumentActiveCategory {
  if (value === 'CP, TP, dan ATP') return 'CP dan TP';
  if (value === 'Prota dan Prosem') return 'Prota';
  return value;
}

export type AdminDocumentGrade =
  | 'Semua'
  | 'Fase E'
  | 'Fase F'
  | '7'
  | '8'
  | '9'
  | '10'
  | '11'
  | '12';
export type AdminDocumentPhase = 'Semua' | 'Fase E' | 'Fase F';
export type AdminDocumentSemester = 'Ganjil' | 'Genap' | 'Tahunan';

export function normalizeDocumentPhase(value: AdminDocumentGrade): AdminDocumentPhase {
  if (value === 'Fase E' || value === '10') return 'Fase E';
  if (value === 'Fase F' || value === '11' || value === '12') return 'Fase F';
  return 'Semua';
}

export function formatDocumentPhaseLabel(value: AdminDocumentGrade): string {
  const phase = normalizeDocumentPhase(value);
  if (phase === 'Fase E') return 'Fase E (Kelas X)';
  if (phase === 'Fase F') return 'Fase F (Kelas XI–XII)';
  if (value === '7' || value === '8' || value === '9') return `Kelas ${value}`;
  return 'Semua Fase';
}

export interface AdminDocument {
  id: string;
  title: string;
  category: AdminDocumentCategory;
  driveUrl: string;
  gradeLevel: AdminDocumentGrade;
  semester: AdminDocumentSemester;
  academicYear?: string;
  description?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

