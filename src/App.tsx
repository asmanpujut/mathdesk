import { collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type NavRoute } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import { AdminAssessmentsPage } from './pages/admin/AdminAssessmentsPage';
import { AdminAttendancePage } from './pages/admin/AdminAttendancePage';
import { AdminClassesPage } from './pages/admin/AdminClassesPage';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminDocumentsPage } from './pages/admin/AdminDocumentsPage';
import { AdminGradeReportPage } from './pages/admin/AdminGradeReportPage';
import { AdminGradesPage } from './pages/admin/AdminGradesPage';
import { AdminJournalsPage } from './pages/admin/AdminJournalsPage';
import { AdminProfilePage } from './pages/admin/AdminProfilePage';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage';
import { HomeroomAssessmentsPage } from './pages/homeroom/HomeroomAssessmentsPage';
import { HomeroomAttendancePage } from './pages/homeroom/HomeroomAttendancePage';
import { HomeroomDashboard } from './pages/homeroom/HomeroomDashboard';
import { HomeroomGradesPage } from './pages/homeroom/HomeroomGradesPage';
import { HomeroomJournalsPage } from './pages/homeroom/HomeroomJournalsPage';
import { LoginPage } from './pages/LoginPage';
import { PendingApprovalPage } from './pages/PendingApprovalPage';
import { PrincipalAttendancePage } from './pages/principal/PrincipalAttendancePage';
import { PrincipalDashboard } from './pages/principal/PrincipalDashboard';
import { PrincipalDocumentsPage } from './pages/principal/PrincipalDocumentsPage';
import { PrincipalJournalsPage } from './pages/principal/PrincipalJournalsPage';
import { StudentAssessmentsPage } from './pages/student/StudentAssessmentsPage';
import { StudentAttendancePage } from './pages/student/StudentAttendancePage';
import { StudentDashboard } from './pages/student/StudentDashboard';
import { StudentGradesPage } from './pages/student/StudentGradesPage';
import { StudentJournalsPage } from './pages/student/StudentJournalsPage';
import { isLeadershipRole, type AcademicSettings, type AppIdentity, type Classroom } from './types/lms';

const DEFAULT_ACADEMIC_SETTINGS: AcademicSettings = {
  activeSemester: 'Ganjil',
  academicYear: '2026/2027',
};

const DEFAULT_APP_IDENTITY: AppIdentity = {
  appName: 'MathDesk',
  logoUrl: '',
};

const APP_IDENTITY_CACHE_KEY = 'mathdesk_app_identity_cache';

function readCachedAppIdentity(): AppIdentity {
  try {
    const raw = localStorage.getItem(APP_IDENTITY_CACHE_KEY);
    if (!raw) return DEFAULT_APP_IDENTITY;
    const parsed = JSON.parse(raw) as Partial<AppIdentity>;
    const appName =
      typeof parsed.appName === 'string' && parsed.appName.trim().length > 0
        ? parsed.appName.trim().slice(0, 60)
        : DEFAULT_APP_IDENTITY.appName;
    const logoUrl =
      typeof parsed.logoUrl === 'string' &&
      (parsed.logoUrl.trim() === '' || /^https?:\/\/.+/.test(parsed.logoUrl.trim()))
        ? parsed.logoUrl.trim().slice(0, 500)
        : '';
    return { appName, logoUrl };
  } catch {
    return DEFAULT_APP_IDENTITY;
  }
}

function saveCachedAppIdentity(identity: AppIdentity) {
  try {
    localStorage.setItem(
      APP_IDENTITY_CACHE_KEY,
      JSON.stringify({ appName: identity.appName, logoUrl: identity.logoUrl })
    );
  } catch {
    // Ignore storage quota or private mode failures
  }
}

function MainRouter() {
  const { firebaseUser, profile, authReady, effectiveRole, effectiveClassId } = useAuth();
  const [activeRoute, setActiveRoute] = useState<NavRoute>('dashboard');
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [academicSettings, setAcademicSettings] = useState<AcademicSettings>(DEFAULT_ACADEMIC_SETTINGS);
  const [appIdentity, setAppIdentity] = useState<AppIdentity>(readCachedAppIdentity);

  const loadAppIdentity = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, 'app_settings', 'identity'));
      if (snap.exists()) {
        const data = snap.data() as Partial<AppIdentity>;
        const next: AppIdentity = {
          appName:
            typeof data.appName === 'string' && data.appName.trim().length > 0
              ? data.appName.trim().slice(0, 60)
              : DEFAULT_APP_IDENTITY.appName,
          logoUrl:
            typeof data.logoUrl === 'string' &&
            (data.logoUrl.trim() === '' || /^https?:\/\/.+/.test(data.logoUrl.trim()))
              ? data.logoUrl.trim().slice(0, 500)
              : '',
          updatedBy: data.updatedBy,
          updatedAt: data.updatedAt,
        };
        setAppIdentity(next);
        saveCachedAppIdentity(next);
      } else {
        setAppIdentity(DEFAULT_APP_IDENTITY);
        saveCachedAppIdentity(DEFAULT_APP_IDENTITY);
      }
    } catch {
      // Keep default or cached identity if rules aren't deployed yet or client is offline
    }
  }, []);

  useEffect(() => {
    loadAppIdentity();
  }, [loadAppIdentity]);

  useEffect(() => {
    document.title = `${appIdentity.appName} — Manajemen Pembelajaran Matematika`;
  }, [appIdentity.appName]);

  const loadAcademicSettings = useCallback(async () => {
    if (!authReady || !firebaseUser || !auth.currentUser || !profile?.isActive) {
      setAcademicSettings(DEFAULT_ACADEMIC_SETTINGS);
      return;
    }
    try {
      const snap = await getDoc(doc(db, 'app_settings', 'academic'));
      if (!auth.currentUser) return;
      if (snap.exists()) {
        const data = snap.data() as Partial<AcademicSettings>;
        const nextSettings: AcademicSettings = {
          activeSemester: data.activeSemester === 'Genap' ? 'Genap' : 'Ganjil',
          academicYear:
            typeof data.academicYear === 'string' && data.academicYear.trim().length >= 4
              ? data.academicYear.trim()
              : DEFAULT_ACADEMIC_SETTINGS.academicYear,
          teacherName:
            typeof data.teacherName === 'string' ? data.teacherName.trim().slice(0, 120) : '',
          teacherNip:
            typeof data.teacherNip === 'string' ? data.teacherNip.trim().slice(0, 40) : '',
          updatedBy: data.updatedBy,
          updatedAt: data.updatedAt,
        };
        setAcademicSettings(nextSettings);

        // One-time silent sync so Admin's existing name/NIP is available to all roles for PDF prints
        if (profile.role === 'admin' && profile.uid) {
          const pName = (profile.displayName || '').trim().slice(0, 120);
          const pNip = (profile.identityNumber || '').trim().slice(0, 40);
          if ((pName && pName !== nextSettings.teacherName) || (pNip && pNip !== nextSettings.teacherNip)) {
            setDoc(
              doc(db, 'app_settings', 'academic'),
              {
                activeSemester: nextSettings.activeSemester,
                academicYear: nextSettings.academicYear,
                teacherName: pName || nextSettings.teacherName || '',
                teacherNip: pNip || nextSettings.teacherNip || '',
                updatedBy: profile.uid,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            )
              .then(() => {
                setAcademicSettings((prev) => ({
                  ...prev,
                  teacherName: pName || prev.teacherName,
                  teacherNip: pNip || prev.teacherNip,
                }));
              })
              .catch(() => {
                // Ignore silent sync errors if offline
              });
          }
        }
      } else {
        setAcademicSettings({
          ...DEFAULT_ACADEMIC_SETTINGS,
          teacherName: profile.role === 'admin' ? (profile.displayName || '').trim() : '',
          teacherNip: profile.role === 'admin' ? (profile.identityNumber || '').trim() : '',
        });
      }
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.GET, 'app_settings/academic');
    }
  }, [authReady, firebaseUser, profile?.isActive, profile?.role, profile?.uid, profile?.displayName, profile?.identityNumber]);

  const loadClasses = useCallback(async () => {
    if (!authReady || !firebaseUser || !auth.currentUser || !profile?.isActive) {
      setClasses([]);
      return;
    }
    try {
      if (profile.role === 'admin' || isLeadershipRole(profile.role)) {
        const snap = await getDocs(
          query(collection(db, 'classes'), orderBy('name', 'asc'), limit(50))
        );
        if (!auth.currentUser) return;
        setClasses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Classroom, 'id'>) })));
      } else if (effectiveClassId) {
        const snap = await getDoc(doc(db, 'classes', effectiveClassId));
        if (!auth.currentUser) return;
        if (snap.exists()) {
          setClasses([{ id: snap.id, ...(snap.data() as Omit<Classroom, 'id'>) }]);
        } else {
          setClasses([]);
        }
      } else {
        setClasses([]);
      }
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, 'classes');
    }
  }, [authReady, firebaseUser, profile?.isActive, profile?.role, effectiveClassId]);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    loadAcademicSettings();
  }, [loadAcademicSettings]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Memuat {appIdentity.appName}...
        </p>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <LoginPage appIdentity={appIdentity} />;
  }

  if (!profile.isActive) {
    return <PendingApprovalPage />;
  }

  const renderContent = () => {
    if (effectiveRole === 'admin') {
      switch (activeRoute) {
        case 'master_students':
          return (
            <AdminClassesPage
              classes={classes}
              academicSettings={academicSettings}
              masterMode="students"
              onRefreshClasses={loadClasses}
            />
          );
        case 'master_classes':
          return (
            <AdminClassesPage
              classes={classes}
              academicSettings={academicSettings}
              masterMode="classes"
              onRefreshClasses={loadClasses}
            />
          );
        case 'master_homeroom':
          return (
            <AdminClassesPage
              classes={classes}
              academicSettings={academicSettings}
              masterMode="homeroom"
              onRefreshClasses={loadClasses}
            />
          );
        case 'master_principal':
          return (
            <AdminClassesPage
              classes={classes}
              academicSettings={academicSettings}
              masterMode="principal"
              onRefreshClasses={loadClasses}
            />
          );
        case 'master_curriculum':
          return (
            <AdminClassesPage
              classes={classes}
              academicSettings={academicSettings}
              masterMode="curriculum"
              onRefreshClasses={loadClasses}
            />
          );
        case 'master_semester':
          return (
            <AdminSettingsPage
              mode="semester"
              classes={classes}
              academicSettings={academicSettings}
              appIdentity={appIdentity}
              onRefreshClasses={loadClasses}
              onRefreshAcademicSettings={loadAcademicSettings}
              onRefreshAppIdentity={loadAppIdentity}
            />
          );
        case 'master_identity':
          return (
            <AdminSettingsPage
              mode="identity"
              classes={classes}
              academicSettings={academicSettings}
              appIdentity={appIdentity}
              onRefreshClasses={loadClasses}
              onRefreshAcademicSettings={loadAcademicSettings}
              onRefreshAppIdentity={loadAppIdentity}
            />
          );
        case 'attendance':
          return (
            <AdminAttendancePage
              classes={classes}
              academicSettings={academicSettings}
              appName={appIdentity.appName}
            />
          );
        case 'journals':
          return (
            <AdminJournalsPage
              classes={classes}
              academicSettings={academicSettings}
              appName={appIdentity.appName}
            />
          );
        case 'assessments':
          return <AdminAssessmentsPage classes={classes} />;
        case 'documents':
          return <AdminDocumentsPage academicSettings={academicSettings} />;
        case 'grades':
          return (
            <AdminGradesPage
              classes={classes}
              academicSettings={academicSettings}
              appName={appIdentity.appName}
            />
          );
        case 'report_grades':
          return (
            <AdminGradeReportPage
              classes={classes}
              academicSettings={academicSettings}
              appName={appIdentity.appName}
            />
          );
        case 'report_attendance':
          return (
            <PrincipalAttendancePage
              classes={classes}
              academicSettings={academicSettings}
              appName={appIdentity.appName}
              headingPrefix="Laporan Absensi"
              subtitle="Rekapitulasi dan ekspor laporan kehadiran siswa di seluruh kelas."
            />
          );
        case 'report_journals':
          return (
            <PrincipalJournalsPage
              classes={classes}
              academicSettings={academicSettings}
              appName={appIdentity.appName}
              headingPrefix="Laporan Jurnal Kelas"
              subtitle="Arsip dan cetak laporan jurnal pembelajaran dari seluruh kelas."
            />
          );
        case 'admin_profile':
          return (
            <AdminProfilePage
              classes={classes}
              academicSettings={academicSettings}
              appIdentity={appIdentity}
              onNavigate={setActiveRoute}
              onRefreshAcademicSettings={loadAcademicSettings}
            />
          );
        case 'dashboard':
        default:
          return (
            <AdminDashboard
              classes={classes}
              academicSettings={academicSettings}
              appIdentity={appIdentity}
              onRefreshClasses={loadClasses}
              onNavigate={setActiveRoute}
            />
          );
      }
    }

    if (effectiveRole === 'kepala_sekolah' || effectiveRole === 'waka_kurikulum') {
      switch (activeRoute) {
        case 'attendance':
          return (
            <PrincipalAttendancePage
              classes={classes}
              academicSettings={academicSettings}
              appName={appIdentity.appName}
            />
          );
        case 'journals':
          return (
            <PrincipalJournalsPage
              classes={classes}
              academicSettings={academicSettings}
              appName={appIdentity.appName}
            />
          );
        case 'documents':
          return <PrincipalDocumentsPage academicSettings={academicSettings} />;
        case 'dashboard':
        default:
          return (
            <PrincipalDashboard
              classes={classes}
              academicSettings={academicSettings}
              role={effectiveRole}
              onNavigate={setActiveRoute}
            />
          );
      }
    }

    if (effectiveRole === 'wali_kelas') {
      switch (activeRoute) {
        case 'attendance':
          return (
            <HomeroomAttendancePage
              classes={classes}
              academicSettings={academicSettings}
              appName={appIdentity.appName}
            />
          );
        case 'journals':
          return (
            <HomeroomJournalsPage
              classes={classes}
              academicSettings={academicSettings}
              appName={appIdentity.appName}
            />
          );
        case 'assessments':
          return <HomeroomAssessmentsPage classes={classes} />;
        case 'grades':
          return (
            <HomeroomGradesPage
              classes={classes}
              academicSettings={academicSettings}
              appName={appIdentity.appName}
            />
          );
        case 'dashboard':
        default:
          return <HomeroomDashboard classes={classes} onNavigate={setActiveRoute} />;
      }
    }

    switch (activeRoute) {
      case 'assessments':
        return <StudentAssessmentsPage />;
      case 'attendance':
        return <StudentAttendancePage />;
      case 'journals':
        return <StudentJournalsPage />;
      case 'grades':
        return <StudentGradesPage />;
      case 'dashboard':
      default:
        return <StudentDashboard classes={classes} onNavigate={setActiveRoute} />;
    }
  };

  return (
    <AppShell
      activeRoute={activeRoute}
      onNavigate={setActiveRoute}
      classes={classes}
      academicSettings={academicSettings}
      appIdentity={appIdentity}
    >
      {renderContent()}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <MainRouter />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
