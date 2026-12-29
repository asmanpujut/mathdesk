import { ArrowRight, Eye, EyeOff, Lock, Moon, Sun, User } from 'lucide-react';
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

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isDark = theme === 'dark';

  const handleMemberSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setSubmitting(true);
    try {
      await signInWithUsernamePassword(username, password);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col relative isolate overflow-x-clip text-navy-900 dark:text-zinc-100">
      {/* Matte Satin Wave & Embossed Geometric Arc Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="w-full h-full"
        >
          <defs>
            {/* Satin wave gradients */}
            <linearGradient id="wave-fill-dark-1" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1b1e22" stopOpacity="0.95" />
              <stop offset="50%" stopColor="#121417" stopOpacity="0.98" />
              <stop offset="100%" stopColor="#0b0c0e" stopOpacity="1" />
            </linearGradient>
            <linearGradient id="wave-fill-dark-2" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#202328" stopOpacity="0.72" />
              <stop offset="60%" stopColor="#14161a" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#0d0f11" stopOpacity="0.96" />
            </linearGradient>
            <linearGradient id="wave-edge-dark" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
              <stop offset="35%" stopColor="rgba(255,255,255,0.10)" />
              <stop offset="75%" stopColor="rgba(255,255,255,0.03)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0.14)" />
            </linearGradient>

            <linearGradient id="wave-fill-light-1" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#e5e7eb" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#d1d5db" stopOpacity="0.55" />
            </linearGradient>
            <linearGradient id="wave-fill-light-2" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#f3f4f6" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#e2e5ea" stopOpacity="0.6" />
            </linearGradient>
            <linearGradient id="wave-edge-light" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(17,19,21,0.10)" />
              <stop offset="50%" stopColor="rgba(17,19,21,0.05)" />
              <stop offset="100%" stopColor="rgba(17,19,21,0.09)" />
            </linearGradient>

            {/* Embossed geometric relief gradients (right edge) */}
            <linearGradient id="relief-dark" x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#26292f" stopOpacity="0.88" />
              <stop offset="48%" stopColor="#171a1e" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#0f1113" stopOpacity="0.98" />
            </linearGradient>
            <linearGradient id="relief-light" x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#d9dde4" stopOpacity="0.72" />
            </linearGradient>
            <filter id="relief-shadow-dark" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="-8" dy="-6" stdDeviation="12" floodColor="#ffffff" floodOpacity="0.045" />
              <feDropShadow dx="12" dy="18" stdDeviation="20" floodColor="#000000" floodOpacity="0.78" />
            </filter>
            <filter id="relief-shadow-light" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="-6" dy="-6" stdDeviation="10" floodColor="#ffffff" floodOpacity="0.85" />
              <feDropShadow dx="10" dy="14" stdDeviation="16" floodColor="#9ca3af" floodOpacity="0.28" />
            </filter>
          </defs>

          {/* Subtle right-edge embossed circular motif (matches the sculptural relief in the reference) */}
          <g
            transform="translate(1365, 445)"
            filter={isDark ? 'url(#relief-shadow-dark)' : 'url(#relief-shadow-light)'}
            opacity={isDark ? 0.92 : 0.72}
          >
            {/* Outer segmented arc — top */}
            <path
              d="M -185 -330 A 380 380 0 0 1 255 -280 L 160 -175 A 240 240 0 0 0 -115 -208 Z"
              fill={isDark ? 'url(#relief-dark)' : 'url(#relief-light)'}
              stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(17,19,21,0.06)'}
              strokeWidth="1.2"
            />
            {/* Outer segmented arc — bottom left */}
            <path
              d="M -285 55 A 295 295 0 0 0 -120 340 L -50 220 A 175 175 0 0 1 -155 40 Z"
              fill={isDark ? 'url(#relief-dark)' : 'url(#relief-light)'}
              stroke={isDark ? 'rgba(255,255,255,0.07)' : 'rgba(17,19,21,0.05)'}
              strokeWidth="1.2"
            />
            {/* Outer segmented arc — left */}
            <path
              d="M -335 -165 A 365 365 0 0 0 -325 22 L -200 10 A 230 230 0 0 1 -205 -105 Z"
              fill={isDark ? 'url(#relief-dark)' : 'url(#relief-light)'}
              stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(17,19,21,0.06)'}
              strokeWidth="1.2"
            />
            {/* Center embossed disc */}
            <circle
              cx="0"
              cy="0"
              r="118"
              fill={isDark ? 'url(#relief-dark)' : 'url(#relief-light)'}
              stroke={isDark ? 'rgba(255,255,255,0.09)' : 'rgba(17,19,21,0.06)'}
              strokeWidth="1.2"
            />
          </g>

          {/* Bottom-left sweeping satin curved waves */}
          <path
            d="M -40 535 C 210 470, 385 690, 690 785 C 940 862, 1185 840, 1480 680 L 1480 940 L -40 940 Z"
            fill={isDark ? 'url(#wave-fill-dark-2)' : 'url(#wave-fill-light-2)'}
          />
          <path
            d="M -40 535 C 210 470, 385 690, 690 785 C 940 862, 1185 840, 1480 680"
            fill="none"
            stroke={isDark ? 'url(#wave-edge-dark)' : 'url(#wave-edge-light)'}
            strokeWidth="1.5"
          />
          <path
            d="M -40 620 C 175 615, 360 760, 625 835 C 860 902, 1165 890, 1480 765 L 1480 940 L -40 940 Z"
            fill={isDark ? 'url(#wave-fill-dark-1)' : 'url(#wave-fill-light-1)'}
          />
          <path
            d="M -40 620 C 175 615, 360 760, 625 835 C 860 902, 1165 890, 1480 765"
            fill="none"
            stroke={isDark ? 'url(#wave-edge-dark)' : 'url(#wave-edge-light)'}
            strokeWidth="1.25"
            opacity="0.7"
          />
        </svg>
      </div>

      {/* Top Header Bar */}
      <header className="w-full px-6 sm:px-10 lg:px-14 pt-6 pb-2 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <AppLogo logoUrl={appIdentity.logoUrl} appName={appIdentity.appName} size="sm" />
          <span
            aria-hidden="true"
            className="h-6 w-px bg-zinc-300 dark:bg-white/20 shrink-0"
          />
          <span className="font-display text-lg font-bold tracking-tight text-navy-900 dark:text-white truncate">
            {appIdentity.appName}
          </span>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
          title={isDark ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap'}
          className="w-10 h-10 rounded-full glass-input border flex items-center justify-center text-navy-700 dark:text-zinc-200 hover:border-amber-500/50 dark:hover:border-amber-400/50 transition-colors shrink-0"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-navy-700" />}
        </button>
      </header>

      {/* Main Split Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-6 sm:px-10 lg:px-14 py-8 lg:py-10 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Hero Branding */}
          <section className="lg:col-span-7 space-y-5 text-center lg:text-left">
            <div className="space-y-3">
              <h1 className="font-display text-4xl sm:text-5xl xl:text-[54px] font-extrabold tracking-tight text-navy-950 dark:text-white leading-[1.08] [text-wrap:balance]">
                {appIdentity.appName}
              </h1>
              <p className="font-display text-2xl sm:text-3xl xl:text-[32px] font-bold tracking-tight text-navy-800 dark:text-zinc-100 leading-[1.22] max-w-xl mx-auto lg:mx-0 [text-wrap:balance]">
                Sistem Administrasi Pembelajaran Matematika
              </p>
            </div>

            {/* Signature short warm gold accent bar */}
            <div
              aria-hidden="true"
              className="w-14 h-1 rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 mx-auto lg:mx-0"
            />

            <div className="space-y-1.5 sm:space-y-2">
              <p className="text-[11.5px] min-[380px]:text-[13px] sm:text-base lg:text-lg text-zinc-600 dark:text-zinc-400 leading-snug whitespace-nowrap sm:whitespace-normal max-w-none sm:max-w-md mx-auto lg:mx-0">
                Mengajar dengan hati, mengelola dengan rapi.
              </p>

              {/* Quiet unboxed feature metadata */}
              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-2.5 gap-y-1 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                <span>Absensi &amp; Rekap</span>
                <span aria-hidden="true">·</span>
                <span>Jurnal Pembelajaran</span>
                <span aria-hidden="true">·</span>
                <span>Buku Nilai &amp; Laporan</span>
              </div>
            </div>
          </section>

          {/* Right Elevated Login Card */}
          <section className="lg:col-span-5 w-full">
            <div className="glass-panel rounded-2xl p-7 sm:p-8 max-w-[440px] w-full mx-auto lg:ml-auto lg:mr-0 space-y-5">
              <div className="space-y-1.5">
                <h2 className="font-display text-[26px] sm:text-[28px] font-bold tracking-tight text-navy-950 dark:text-white leading-tight">
                  Selamat Datang!
                </h2>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  Masuk untuk mengakses Layanan {appIdentity.appName}
                </p>
              </div>

              {!connectionOk && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700/70 rounded-lg text-xs text-amber-900 dark:text-amber-200">
                  Koneksi ke layanan sedang offline atau belum siap. Periksa jaringan Anda.
                </div>
              )}

              {authError && (
                <div className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 rounded-lg text-xs text-red-800 dark:text-red-200 space-y-2">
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

              {/* Primary Username / Password Form */}
              <form onSubmit={handleMemberSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-username"
                    className="block text-xs font-medium text-navy-700 dark:text-zinc-300"
                  >
                    ID Pengguna / Username
                  </label>
                  <div className="relative">
                    <User
                      aria-hidden="true"
                      className="w-4 h-4 text-zinc-400 dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      id="login-username"
                      type="text"
                      required
                      autoComplete="username"
                      placeholder="Masukkan username Anda"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm glass-input text-navy-900 dark:text-zinc-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400/70"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-navy-700 dark:text-zinc-300"
                  >
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <Lock
                      aria-hidden="true"
                      className="w-4 h-4 text-zinc-400 dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      placeholder="Masukkan kata sandi Anda"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-10 pr-10 py-2.5 text-sm glass-input text-navy-900 dark:text-zinc-100 border rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400/70"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-navy-700 dark:hover:text-zinc-200 transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-4 btn-gold text-sm font-bold rounded-lg whitespace-nowrap mt-1"
                >
                  {submitting ? 'Memverifikasi...' : 'Masuk'}
                </button>
              </form>

              {/* Divider */}
              <div className="flex items-center gap-3 pt-1">
                <div className="h-px flex-1 bg-zinc-200 dark:bg-white/10" />
                <span className="text-[11px] font-medium tracking-wider text-zinc-400 dark:text-zinc-500">
                  ATAU
                </span>
                <div className="h-px flex-1 bg-zinc-200 dark:bg-white/10" />
              </div>

              {/* Real Admin Google Sign-In Tile */}
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  void signInWithGoogle();
                }}
                className="w-full group flex items-center justify-between gap-3 px-4 py-3 glass-subtle hover:bg-zinc-100 dark:hover:bg-white/[0.06] border rounded-xl text-left transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-zinc-200/80 dark:bg-white/[0.07] border border-zinc-300/70 dark:border-white/10 flex items-center justify-center shrink-0">
                    <svg className="w-4 h-4 text-navy-800 dark:text-zinc-100" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                      />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-sm font-semibold text-navy-900 dark:text-white truncate">
                      Masuk dengan Google
                    </span>
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      Khusus Guru Matematika (Admin)
                    </span>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-amber-600 dark:group-hover:text-amber-300 group-hover:translate-x-0.5 transition-all shrink-0" />
              </button>

              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 text-center">
                Crafted by{' '}
                <span className="font-script text-[17px] leading-none font-bold text-navy-900 dark:text-amber-300 align-baseline ml-0.5">
                  Adi Stiawan
                </span>
              </p>
            </div>
          </section>
        </div>
      </main>

      {/* Bottom Footer */}
      <footer className="w-full px-6 sm:px-10 lg:px-14 pb-6 pt-2">
        <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center lg:text-left">
          &copy; {new Date().getFullYear()} {appIdentity.appName} &bull; SMA Negeri 2 Pujut
        </p>
      </footer>
    </div>
  );
}
