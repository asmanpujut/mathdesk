import {
  BookOpen,
  Calculator,
  CalendarCheck,
  Eye,
  EyeOff,
  KeyRound,
  Moon,
  Sun,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { AppLogo } from '../components/AppLogo';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import type { AppIdentity } from '../types/lms';

interface LoginPageProps {
  appIdentity: AppIdentity;
}

export function LoginPage({ appIdentity }: LoginPageProps) {
  const {
    signInWithGoogle,
    signInWithUsernamePassword,
    authError,
    emailProviderDisabled,
    clearAuthError,
    connectionOk,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [loginTab, setLoginTab] = useState<'member' | 'admin'>('member');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleMemberSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await signInWithUsernamePassword(username, password);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 relative isolate overflow-x-clip">
      {/* Ambient refractive light orbs behind Login glass panes */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="glass-orb-sky absolute -top-24 -left-24 w-[460px] h-[460px] rounded-full blur-3xl opacity-90" />
        <div className="glass-orb-indigo absolute top-16 right-8 w-[480px] h-[480px] rounded-full blur-3xl opacity-85" />
        <div className="glass-orb-violet absolute -bottom-28 left-1/3 w-[520px] h-[520px] rounded-full blur-3xl opacity-80" />
        <div className="glass-orb-teal absolute bottom-10 -right-16 w-[380px] h-[380px] rounded-full blur-3xl opacity-75" />
      </div>

      {/* Left Side — Translucent Sapphire Glass Mathematical Coordinate Grid Visual */}
      <section
        aria-label="Ilustrasi koordinat matematika"
        className="hidden lg:flex flex-col justify-between bg-slate-900/68 dark:bg-slate-950/58 backdrop-blur-2xl text-slate-100 p-10 xl:p-14 relative overflow-hidden border-r border-white/25 dark:border-white/12 shadow-[inset_-1px_0_0_rgba(255,255,255,0.12)]"
      >
        {/* Full-bleed Cartesian Coordinate Grid & Plotted Functions */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 900"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 w-full h-full"
        >
          <defs>
            <pattern id="minor-grid" width="25" height="25" patternUnits="userSpaceOnUse">
              <path
                d="M 25 0 L 0 0 0 25"
                fill="none"
                stroke="rgba(148, 163, 184, 0.08)"
                strokeWidth="1"
              />
            </pattern>
            <pattern id="major-grid" width="100" height="100" patternUnits="userSpaceOnUse">
              <rect width="100" height="100" fill="url(#minor-grid)" />
              <path
                d="M 100 0 L 0 0 0 100"
                fill="none"
                stroke="rgba(148, 163, 184, 0.18)"
                strokeWidth="1"
              />
            </pattern>
            <radialGradient id="grid-glow" cx="50%" cy="46%" r="55%">
              <stop offset="0%" stopColor="rgba(37, 99, 235, 0.18)" />
              <stop offset="100%" stopColor="rgba(15, 23, 42, 0)" />
            </radialGradient>
          </defs>

          <rect width="800" height="900" fill="url(#major-grid)" />
          <rect width="800" height="900" fill="url(#grid-glow)" />

          {/* Main Coordinate Axes centered at (400, 420) */}
          <line
            x1="40"
            y1="420"
            x2="760"
            y2="420"
            stroke="rgba(226, 232, 240, 0.45)"
            strokeWidth="1.5"
          />
          <line
            x1="400"
            y1="60"
            x2="400"
            y2="780"
            stroke="rgba(226, 232, 240, 0.45)"
            strokeWidth="1.5"
          />

          {/* Axis Arrows */}
          <polygon points="764,420 752,415 752,425" fill="rgba(226, 232, 240, 0.55)" />
          <polygon points="400,56 395,68 405,68" fill="rgba(226, 232, 240, 0.55)" />

          {/* Axis Tick Marks & Coordinate Numbers */}
          {[100, 200, 300, 500, 600, 700].map((x) => (
            <g key={`xtick-${x}`}>
              <line
                x1={x}
                y1="415"
                x2={x}
                y2="425"
                stroke="rgba(226, 232, 240, 0.45)"
                strokeWidth="1.2"
              />
              <text
                x={x}
                y="442"
                textAnchor="middle"
                fill="rgba(148, 163, 184, 0.75)"
                fontSize="12"
                fontFamily="JetBrains Mono, monospace"
              >
                {(x - 400) / 100}
              </text>
            </g>
          ))}

          {[120, 220, 320, 520, 620, 720].map((y) => (
            <g key={`ytick-${y}`}>
              <line
                x1="395"
                y1={y}
                x2="405"
                y2={y}
                stroke="rgba(226, 232, 240, 0.45)"
                strokeWidth="1.2"
              />
              <text
                x="384"
                y={y + 4}
                textAnchor="end"
                fill="rgba(148, 163, 184, 0.75)"
                fontSize="12"
                fontFamily="JetBrains Mono, monospace"
              >
                {(420 - y) / 100}
              </text>
            </g>
          ))}

          {/* Axis Labels */}
          <text
            x="752"
            y="404"
            textAnchor="end"
            fill="rgba(226, 232, 240, 0.85)"
            fontSize="14"
            fontStyle="italic"
            fontFamily="JetBrains Mono, monospace"
          >
            x
          </text>
          <text
            x="414"
            y="74"
            fill="rgba(226, 232, 240, 0.85)"
            fontSize="14"
            fontStyle="italic"
            fontFamily="JetBrains Mono, monospace"
          >
            y
          </text>
          <text
            x="386"
            y="438"
            textAnchor="end"
            fill="rgba(148, 163, 184, 0.8)"
            fontSize="12"
            fontFamily="JetBrains Mono, monospace"
          >
            0
          </text>

          {/* Geometric Right Triangle Projection for Point P(2, 2) at (600, 220) */}
          <polygon
            points="400,420 600,420 600,220"
            fill="rgba(59, 130, 246, 0.1)"
            stroke="rgba(96, 165, 250, 0.35)"
            strokeDasharray="5 5"
            strokeWidth="1.2"
          />

          {/* Parabolic Curve y = 0.5x^2 (scaled 100px = 1 unit around (400, 420)) */}
          <path
            d="M 140 82 Q 400 758 660 82"
            fill="none"
            stroke="#60A5FA"
            strokeWidth="2.5"
          />

          {/* Linear Tangent / Secant Line */}
          <line
            x1="150"
            y1="545"
            x2="710"
            y2="125"
            stroke="rgba(52, 211, 153, 0.72)"
            strokeWidth="1.75"
            strokeDasharray="6 6"
          />

          {/* Key Coordinate Points */}
          <circle cx="400" cy="420" r="4.5" fill="#F8FAFC" />
          <circle cx="600" cy="220" r="5" fill="#60A5FA" stroke="#0F172A" strokeWidth="2" />
          <circle cx="200" cy="220" r="4" fill="#34D399" stroke="#0F172A" strokeWidth="2" />

          {/* Clean Coordinate Callout Labels */}
          <text
            x="612"
            y="214"
            fill="#BAE6FD"
            fontSize="13"
            fontFamily="JetBrains Mono, monospace"
          >
            P(2, 2)
          </text>
          <text
            x="194"
            y="206"
            textAnchor="end"
            fill="#A7F3D0"
            fontSize="13"
            fontFamily="JetBrains Mono, monospace"
          >
            Q(-2, 2)
          </text>
          <text
            x="636"
            y="108"
            fill="rgba(147, 197, 253, 0.85)"
            fontSize="13"
            fontFamily="JetBrains Mono, monospace"
          >
            f(x) = ½x²
          </text>
        </svg>

        {/* Subtle Scrim at Top & Bottom for Guaranteed Text Readability */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-slate-950/85 via-slate-950/40 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-slate-950/95 via-slate-950/75 to-transparent"
        />

        {/* Top Mathematical Notation Strip */}
        <div className="relative z-10 flex items-center justify-between text-xs text-slate-300 font-mono">
          <span>Kartesius ℝ² · f(x) = ½x²</span>
          <span>∑ · ∫ · π</span>
        </div>

        {/* Bottom Editorial Copy in Frosted Glass */}
        <div className="relative z-10 space-y-5 max-w-lg text-center rounded-2xl p-6 bg-white/10 backdrop-blur-2xl border border-white/25 shadow-[0_20px_50px_-16px_rgba(2,6,23,0.55),inset_0_1px_0_rgba(255,255,255,0.32)]">
          <div className="space-y-3">
            <h1 className="font-display text-3xl xl:text-4xl font-bold text-white leading-tight [text-wrap:balance]">
              {appIdentity.appName}
            </h1>
            <p className="text-base text-slate-200/90 leading-relaxed">
              Mengajar dengan hati, mengelola dengan rapi.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/15 text-xs text-slate-200">
            <div className="flex flex-col items-center gap-1.5">
              <CalendarCheck className="w-4 h-4 text-blue-300 shrink-0" />
              <span>Absensi &amp; Rekap Bulanan</span>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-blue-300 shrink-0" />
              <span>Jurnal Pembelajaran</span>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <Calculator className="w-4 h-4 text-blue-300 shrink-0" />
              <span>Buku Nilai &amp; Laporan</span>
            </div>
          </div>
        </div>
      </section>

      {/* Right Side — Login Form with Centered App Name Logo */}
      <main className="flex flex-col justify-between p-6 sm:p-10 lg:p-12 relative">
        <div className="flex items-center justify-between lg:justify-end">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono lg:hidden">
            <span>f(x)</span>
            <span aria-hidden="true">·</span>
            <span>∑</span>
            <span aria-hidden="true">·</span>
            <span>π</span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium glass-panel text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/70 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}</span>
          </button>
        </div>

        <div className="w-full max-w-md mx-auto my-auto py-8">
          <div className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
            {/* Centered App Name Logo */}
            <div className="flex flex-col items-center text-center space-y-3">
              <AppLogo logoUrl={appIdentity.logoUrl} appName={appIdentity.appName} size="lg" />
              <div>
                <span className="block font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {appIdentity.appName}
                </span>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Masuk ke Akun Pembelajaran Matematika
                </p>
              </div>
            </div>

            {/* Segmented Login Role Selector */}
            <div className="grid grid-cols-2 gap-1 p-1 glass-track rounded-xl">
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setLoginTab('member');
                }}
                className={`py-2 px-3 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                  loginTab === 'member'
                    ? 'glass-tab-active'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                Siswa &amp; Wali Kelas
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setLoginTab('admin');
                }}
                className={`py-2 px-3 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                  loginTab === 'admin'
                    ? 'glass-tab-active'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                Admin (Guru)
              </button>
            </div>

            {!connectionOk && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-amber-900 dark:text-amber-200">
                Koneksi ke Firebase sedang offline atau belum siap. Periksa jaringan Anda.
              </div>
            )}

            {authError && (
              <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-200 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span>{authError}</span>
                  <button
                    type="button"
                    onClick={clearAuthError}
                    className="text-red-700 dark:text-red-300 underline shrink-0"
                  >
                    Tutup
                  </button>
                </div>
                {emailProviderDisabled && (
                  <p className="text-[11px] text-red-700 dark:text-red-300 leading-relaxed">
                    Langkah aktivasi: Buka Firebase Console → Authentication → Sign-in method →
                    Add new provider → pilih <strong>Email/Password</strong> → aktifkan lalu Save.
                  </p>
                )}
              </div>
            )}

            {loginTab === 'member' ? (
              <form onSubmit={handleMemberSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-username"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Username
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    required
                    autoComplete="username"
                    placeholder="Contoh: alya.xi1"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      placeholder="Masukkan password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3 py-2.5 pr-10 text-sm glass-input text-slate-900 dark:text-slate-100 border rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-xl transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  <KeyRound className="w-4 h-4 shrink-0" />
                  <span>{submitting ? 'Memverifikasi...' : 'Masuk dengan Username'}</span>
                </button>

                <p className="text-xs text-slate-500 dark:text-slate-400 text-center pt-1">
                  Gunakan username dan password yang diberikan oleh Guru Matematika Anda.
                </p>
              </form>
            ) : (
              <div className="space-y-4">
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed text-center">
                  Masuk sebagai Guru Matematika (Admin) menggunakan akun Google terdaftar untuk
                  mengelola kelas, absensi, jurnal pembelajaran, dan buku nilai.
                </p>
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-xl transition-colors whitespace-nowrap"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                    />
                  </svg>
                  <span>Masuk Admin dengan Google</span>
                </button>
              </div>
            )}

            <p className="pt-4 border-t border-slate-300/40 dark:border-slate-700/40 text-center text-xs text-slate-600 dark:text-slate-400">
              &copy; {new Date().getFullYear()} {appIdentity.appName} &bull; SMA Negeri 2 Pujut
            </p>
          </div>
        </div>

        <div className="hidden lg:block h-5" aria-hidden="true" />
      </main>
    </div>
  );
}
