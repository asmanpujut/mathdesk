import {
  Award,
  BookOpen,
  Briefcase,
  CalendarCheck,
  CalendarRange,
  ChevronDown,
  ClipboardCheck,
  Eye,
  FileBarChart,
  FileSpreadsheet,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Palette,
  School,
  Shield,
  Sun,
  UserCheck,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import {
  isLeadershipRole,
  type AcademicSettings,
  type AppIdentity,
  type Classroom,
  type UserRole,
} from '../types/lms';
import { AppLogo } from './AppLogo';
import { UserAvatar } from './UserAvatar';

export type NavRoute =
  | 'dashboard'
  | 'master_students'
  | 'master_classes'
  | 'master_homeroom'
  | 'master_principal'
  | 'master_curriculum'
  | 'master_semester'
  | 'master_identity'
  | 'grades'
  | 'attendance'
  | 'journals'
  | 'assessments'
  | 'documents'
  | 'report_grades'
  | 'report_attendance'
  | 'report_journals'
  | 'admin_profile';

interface AppShellProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  classes: Classroom[];
  academicSettings?: AcademicSettings;
  appIdentity: AppIdentity;
  children: ReactNode;
}

interface NavItem {
  id: NavRoute;
  label: string;
  shortLabel?: string;
  icon: typeof LayoutDashboard;
}

interface NavGroup {
  key: string;
  label?: string; // undefined => standalone top-level item(s)
  items: NavItem[];
}

const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    key: 'main',
    items: [{ id: 'dashboard', label: 'Dashboard', shortLabel: 'Beranda', icon: LayoutDashboard }],
  },
  {
    key: 'master',
    label: 'Data Master',
    items: [
      { id: 'master_students', label: 'Siswa', shortLabel: 'Siswa', icon: GraduationCap },
      { id: 'master_classes', label: 'Kelas', shortLabel: 'Kelas', icon: School },
      { id: 'master_homeroom', label: 'Wali Kelas', shortLabel: 'Wali', icon: UserCheck },
      {
        id: 'master_principal',
        label: 'Kepala Sekolah',
        shortLabel: 'Kepsek',
        icon: Shield,
      },
      {
        id: 'master_curriculum',
        label: 'Waka Kurikulum',
        shortLabel: 'Waka',
        icon: Briefcase,
      },
      {
        id: 'master_semester',
        label: 'Semester Aktif',
        shortLabel: 'Semester',
        icon: CalendarRange,
      },
      {
        id: 'master_identity',
        label: 'Identitas Aplikasi',
        shortLabel: 'Identitas',
        icon: Palette,
      },
    ],
  },
  {
    key: 'academic',
    label: 'Akademik',
    items: [
      { id: 'grades', label: 'Nilai Siswa', shortLabel: 'Nilai', icon: Award },
      { id: 'attendance', label: 'Absensi Siswa', shortLabel: 'Absensi', icon: CalendarCheck },
      { id: 'journals', label: 'Jurnal Kelas', shortLabel: 'Jurnal', icon: BookOpen },
      { id: 'assessments', label: 'Asesmen', shortLabel: 'Asesmen', icon: ClipboardCheck },
      { id: 'documents', label: 'Berkas Guru', shortLabel: 'Berkas', icon: FolderOpen },
    ],
  },
  {
    key: 'reports',
    label: 'Laporan',
    items: [
      { id: 'report_grades', label: 'Laporan Nilai', shortLabel: 'Lap. Nilai', icon: FileBarChart },
      {
        id: 'report_attendance',
        label: 'Laporan Absensi',
        shortLabel: 'Lap. Absen',
        icon: FileSpreadsheet,
      },
      {
        id: 'report_journals',
        label: 'Laporan Jurnal Kelas',
        shortLabel: 'Lap. Jurnal',
        icon: BookOpen,
      },
    ],
  },
  {
    key: 'profile',
    items: [
      { id: 'admin_profile', label: 'Profil Guru (Admin)', shortLabel: 'Profil', icon: UserCircle },
    ],
  },
];

const STUDENT_NAV_GROUPS: NavGroup[] = [
  {
    key: 'main',
    items: [{ id: 'dashboard', label: 'Dashboard', shortLabel: 'Beranda', icon: LayoutDashboard }],
  },
  {
    key: 'academic',
    label: 'Akademik',
    items: [
      { id: 'grades', label: 'Nilai Siswa', shortLabel: 'Nilai', icon: Award },
      { id: 'attendance', label: 'Absensi Siswa', shortLabel: 'Absensi', icon: CalendarCheck },
      { id: 'journals', label: 'Jurnal Kelas', shortLabel: 'Jurnal', icon: BookOpen },
      { id: 'assessments', label: 'Asesmen', shortLabel: 'Asesmen', icon: ClipboardCheck },
    ],
  },
];

const HOMEROOM_NAV_GROUPS: NavGroup[] = [
  {
    key: 'main',
    items: [{ id: 'dashboard', label: 'Dashboard', shortLabel: 'Beranda', icon: LayoutDashboard }],
  },
  {
    key: 'academic',
    label: 'Akademik',
    items: [
      { id: 'grades', label: 'Nilai Siswa', shortLabel: 'Nilai', icon: Award },
      { id: 'attendance', label: 'Absensi Siswa', shortLabel: 'Absensi', icon: CalendarCheck },
      { id: 'journals', label: 'Jurnal Kelas', shortLabel: 'Jurnal', icon: BookOpen },
      { id: 'assessments', label: 'Asesmen', shortLabel: 'Asesmen', icon: ClipboardCheck },
    ],
  },
];

const PRINCIPAL_NAV_GROUPS: NavGroup[] = [
  {
    key: 'main',
    items: [{ id: 'dashboard', label: 'Ringkasan', shortLabel: 'Ringkasan', icon: LayoutDashboard }],
  },
  {
    key: 'academic',
    label: 'Akademik',
    items: [
      { id: 'attendance', label: 'Absensi Siswa', shortLabel: 'Absensi', icon: CalendarCheck },
      { id: 'journals', label: 'Jurnal Kelas', shortLabel: 'Jurnal', icon: BookOpen },
      { id: 'documents', label: 'Berkas Guru', shortLabel: 'Berkas', icon: FolderOpen },
    ],
  },
];

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Guru Matematika (Admin)',
  siswa: 'Siswa',
  wali_kelas: 'Wali Kelas (Read-Only)',
  kepala_sekolah: 'Kepala Sekolah (Read-Only)',
  waka_kurikulum: 'Waka Kurikulum (Read-Only)',
};

export function AppShell({
  activeRoute,
  onNavigate,
  classes,
  academicSettings,
  appIdentity,
  children,
}: AppShellProps) {
  const { firebaseUser, profile, effectiveRole, effectiveClassId, isPreviewing, setPreviewMode, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const navGroups =
    effectiveRole === 'admin'
      ? ADMIN_NAV_GROUPS
      : isLeadershipRole(effectiveRole)
      ? PRINCIPAL_NAV_GROUPS
      : effectiveRole === 'wali_kelas'
      ? HOMEROOM_NAV_GROUPS
      : STUDENT_NAV_GROUPS;

  const flatItems = navGroups.flatMap((g) => g.items);
  const activeNavLabel = flatItems.find((n) => n.id === activeRoute)?.label || 'Dashboard';

  // Choose concise bottom nav shortcuts for mobile
  const mobileQuickItems: NavItem[] =
    effectiveRole === 'admin'
      ? [
          { id: 'dashboard', label: 'Dashboard', shortLabel: 'Beranda', icon: LayoutDashboard },
          { id: 'master_students', label: 'Siswa', shortLabel: 'Siswa', icon: Users },
          { id: 'grades', label: 'Nilai', shortLabel: 'Nilai', icon: Award },
          { id: 'attendance', label: 'Absensi', shortLabel: 'Absensi', icon: CalendarCheck },
          { id: 'journals', label: 'Jurnal', shortLabel: 'Jurnal', icon: BookOpen },
        ]
      : flatItems.slice(0, 5);

  const showMobileMore = flatItems.length > mobileQuickItems.length;

  const handleNavClick = (route: NavRoute) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderNavGroups = (compact = false) => (
    <div className="space-y-3">
      {navGroups.map((group) => {
        const isStandalone = !group.label;
        const isCollapsed = Boolean(collapsedGroups[group.key]);
        const hasActiveChild = group.items.some((item) => item.id === activeRoute);

        if (isStandalone) {
          return (
            <div key={group.key} className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3 ${
                      compact ? 'py-2' : 'py-2.5'
                    } rounded-xl text-sm font-medium transition-all text-left ${
                      active
                        ? 'glass-tab-active text-amber-700 dark:text-amber-300'
                        : 'text-zinc-700 dark:text-zinc-300 border border-transparent hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/50 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          );
        }

        return (
          <div key={group.key} className="space-y-1">
            <button
              type="button"
              onClick={() => toggleGroup(group.key)}
              aria-expanded={!isCollapsed}
              className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
            >
              <span className={hasActiveChild ? 'text-amber-700 dark:text-amber-400' : ''}>
                {group.label}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                  isCollapsed ? '-rotate-90' : ''
                }`}
              />
            </button>

            {!isCollapsed && (
              <div className="space-y-0.5 pl-2 ml-3 border-l border-slate-300/50 dark:border-slate-700/50">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeRoute === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      title={item.label}
                      className={`w-full flex items-center gap-2.5 px-2.5 ${
                        compact ? 'py-2' : 'py-2'
                      } rounded-xl text-[13px] font-medium transition-all text-left ${
                        active
                          ? 'glass-tab-active text-amber-700 dark:text-amber-300'
                          : 'text-zinc-700 dark:text-zinc-300 border border-transparent hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/50 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row relative isolate">
      {/* Subtle monochrome satin wave backdrop matching the login screen */}
      <div aria-hidden="true" className="no-print pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="w-full h-full opacity-55 dark:opacity-75"
        >
          <path
            d="M -40 580 C 260 510, 480 730, 820 800 C 1080 855, 1280 820, 1480 710 L 1480 940 L -40 940 Z"
            fill="currentColor"
            className="text-zinc-200/50 dark:text-black/35"
          />
          <path
            d="M -40 580 C 260 510, 480 730, 820 800 C 1080 855, 1280 820, 1480 710"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
            className="text-zinc-300/70 dark:text-white/[0.06]"
          />
          <circle
            cx="1380"
            cy="240"
            r="260"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            className="text-zinc-300/50 dark:text-white/[0.04]"
          />
          <circle
            cx="1380"
            cy="240"
            r="170"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            className="text-zinc-300/40 dark:text-white/[0.03]"
          />
        </svg>
      </div>

      {/* Desktop Floating Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 glass-nav border rounded-2xl sticky top-4 m-4 mr-0 h-[calc(100vh-2rem)] overflow-hidden">
        <div className="px-6 py-5 border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center gap-2.5">
          <AppLogo logoUrl={appIdentity.logoUrl} appName={appIdentity.appName} size="sm" />
          <div className="min-w-0">
            <span className="block font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate leading-tight">
              {appIdentity.appName}
            </span>
            {academicSettings && (
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate tabular-nums">
                Sem. {academicSettings.activeSemester} · {academicSettings.academicYear}
              </span>
            )}
          </div>
        </div>

        <nav aria-label="Menu utama" className="flex-1 p-3.5 overflow-y-auto">
          {renderNavGroups(false)}
        </nav>

        {/* Admin Role Preview Switcher */}
        {profile?.role === 'admin' && (
          <div className="p-4 border-t border-slate-300/40 dark:border-slate-700/40 space-y-2 glass-subtle">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Pratinjau Peran</span>
            </div>
            <select
              aria-label="Pilih mode pratinjau peran"
              value={isPreviewing ? `${effectiveRole}:${effectiveClassId || ''}` : 'admin'}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'admin') {
                  setPreviewMode(null, null);
                } else {
                  const [rolePart, classPart] = val.split(':');
                  setPreviewMode(
                    rolePart as UserRole,
                    isLeadershipRole(rolePart as UserRole) ? null : classPart || classes[0]?.id || null
                  );
                }
                onNavigate('dashboard');
              }}
              className="w-full px-2.5 py-1.5 text-xs glass-input border rounded-lg text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-amber-400/70"
            >
              <option value="admin">Mode Admin (Asli)</option>
              <option value="kepala_sekolah:">Pratinjau Kepala Sekolah</option>
              <option value="waka_kurikulum:">Pratinjau Waka Kurikulum</option>
              {classes.map((cls) => (
                <option key={`siswa-${cls.id}`} value={`siswa:${cls.id}`}>
                  Pratinjau Siswa · {cls.name}
                </option>
              ))}
              {classes.map((cls) => (
                <option key={`wali-${cls.id}`} value={`wali_kelas:${cls.id}`}>
                  Pratinjau Wali Kelas · {cls.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="p-4 border-t border-slate-300/40 dark:border-slate-700/40 space-y-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <UserAvatar
              photoUrl={profile?.photoUrl || firebaseUser?.photoURL}
              name={profile?.displayName}
              size="sm"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                {profile?.displayName}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                {effectiveRole ? ROLE_LABELS[effectiveRole] : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 glass-input border hover:bg-white/80 dark:hover:bg-slate-800/80 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-24 lg:pb-4">
        {/* Floating Glass Top Bar */}
        <header className="no-print sticky top-3 lg:top-4 z-20 mx-3 sm:mx-6 lg:mx-8 mt-3 lg:mt-4 glass-nav border rounded-2xl px-4 lg:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 rounded-xl hover:bg-white/40 dark:hover:bg-white/10 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400 min-w-0">
              <span className="lg:hidden font-display font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap truncate max-w-[140px]">
                {appIdentity.appName}
              </span>
              <span className="lg:hidden text-slate-400/70 dark:text-slate-600" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeNavLabel}
              </span>
              {academicSettings && (
                <>
                  <span className="hidden md:inline text-slate-400/70 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="hidden md:inline text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                    Semester {academicSettings.activeSemester} ({academicSettings.academicYear})
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 text-xs text-slate-700 dark:text-slate-300">
            <span className="hidden sm:inline whitespace-nowrap">
              {profile?.displayName ? `${profile.displayName} · ` : ''}
              {effectiveRole ? ROLE_LABELS[effectiveRole] : ''}
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-slate-700 dark:text-slate-200 rounded-xl transition-all whitespace-nowrap"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Terang' : 'Gelap'}</span>
            </button>
          </div>
        </header>

        {/* Preview Banner */}
        {isPreviewing && (
          <div className="no-print mx-3 sm:mx-6 lg:mx-8 mt-3 rounded-2xl bg-amber-100/55 dark:bg-amber-950/45 backdrop-blur-xl border border-amber-300/65 dark:border-amber-600/45 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 font-medium">
              Sedang melihat mode pratinjau sebagai{' '}
              <strong>
                {effectiveRole === 'siswa'
                  ? 'Siswa'
                  : effectiveRole === 'kepala_sekolah'
                  ? 'Kepala Sekolah'
                  : effectiveRole === 'waka_kurikulum'
                  ? 'Waka Kurikulum'
                  : 'Wali Kelas'}
              </strong>
              {!isLeadershipRole(effectiveRole) && effectiveClassId
                ? ` · Kelas ${classes.find((c) => c.id === effectiveClassId)?.name || effectiveClassId}`
                : ''}
            </p>
            <button
              type="button"
              onClick={() => {
                setPreviewMode(null, null);
                onNavigate('dashboard');
              }}
              className="px-3 py-1.5 text-xs font-medium text-amber-950 dark:text-amber-100 glass-input border border-amber-400/50 dark:border-amber-500/40 rounded-xl transition-colors whitespace-nowrap"
            >
              Kembali ke Mode Admin
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto print-only-full">
          {children}
        </main>

        <footer className="no-print px-4 sm:px-6 lg:px-8 pb-6 pt-2 max-w-6xl w-full mx-auto">
          <p className="pt-4 border-t border-slate-300/40 dark:border-slate-700/40 text-center text-xs text-slate-600 dark:text-slate-400">
            &copy; {new Date().getFullYear()} {appIdentity.appName} &bull; SMA Negeri 2 Pujut
          </p>
        </footer>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 glass-scrim"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] glass-modal h-full flex flex-col border-r z-10">
            <div className="px-5 py-4 border-b border-slate-300/40 dark:border-slate-700/40 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <AppLogo logoUrl={appIdentity.logoUrl} appName={appIdentity.appName} size="sm" />
                <div className="min-w-0">
                  <span className="block font-display font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
                    {appIdentity.appName}
                  </span>
                  {academicSettings && (
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Sem. {academicSettings.activeSemester} · {academicSettings.academicYear}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Menu mobile" className="flex-1 p-3.5 overflow-y-auto">
              {renderNavGroups(true)}
            </nav>
            <div className="p-4 border-t border-white/40 dark:border-white/10 space-y-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserAvatar
                  photoUrl={profile?.photoUrl || firebaseUser?.photoURL}
                  name={profile?.displayName}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {profile?.displayName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                    {profile?.username ? `@${profile.username}` : profile?.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={signOut}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 glass-input border rounded-xl"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Mobile Glass Bottom Dock */}
      <nav
        aria-label="Navigasi cepat mobile"
        className="no-print lg:hidden fixed bottom-[max(0.625rem,env(safe-area-inset-bottom))] inset-x-3 sm:max-w-lg sm:mx-auto z-30 glass-nav border rounded-2xl flex items-stretch gap-1 p-1.5"
      >
        {mobileQuickItems.map((item) => {
          const Icon = item.icon;
          const active = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`flex flex-col items-center justify-center gap-1 h-[54px] px-1 rounded-xl min-w-0 flex-1 basis-0 border transition-all ${
                active
                  ? 'glass-tab-active text-amber-700 dark:text-amber-300'
                  : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={active ? 2.2 : 1.85} />
              <span className="text-[10px] sm:text-[11px] font-medium leading-none tracking-[-0.01em] truncate max-w-full">
                {item.shortLabel || item.label.split(' ')[0]}
              </span>
            </button>
          );
        })}
        {showMobileMore && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`flex flex-col items-center justify-center gap-1 h-[54px] px-1 rounded-xl min-w-0 flex-1 basis-0 border transition-all ${
              !mobileQuickItems.some((n) => n.id === activeRoute)
                ? 'glass-tab-active text-amber-700 dark:text-amber-300'
                : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <Menu
              className="w-[18px] h-[18px] shrink-0"
              strokeWidth={!mobileQuickItems.some((n) => n.id === activeRoute) ? 2.2 : 1.85}
            />
            <span className="text-[10px] sm:text-[11px] font-medium leading-none tracking-[-0.01em] truncate max-w-full">
              Lainnya
            </span>
          </button>
        )}
      </nav>
    </div>
  );
}
