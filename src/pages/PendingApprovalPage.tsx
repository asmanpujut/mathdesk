import { Clock, LogOut, Moon, RefreshCw, Sun } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';

export function PendingApprovalPage() {
  const { profile, refreshProfile, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="max-w-md w-full glass-panel rounded-2xl p-8 space-y-6 text-center">
        <div className="flex justify-end -mt-2 -mr-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Ubah tema"
            className="p-2 text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10 rounded-lg"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="w-12 h-12 rounded-xl bg-amber-100/70 dark:bg-amber-950/60 border border-amber-300/60 dark:border-amber-700/60 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
          <Clock className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Menunggu Verifikasi Guru Matematika
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Akun Anda (<span className="font-medium text-slate-900 dark:text-slate-100">{profile?.username || profile?.email}</span>) sudah
            tercatat, namun belum diaktifkan atau belum dimasukkan ke dalam kelas oleh Admin.
          </p>
        </div>

        <div className="glass-subtle border rounded-xl p-4 text-left text-xs text-slate-600 dark:text-slate-300 space-y-1">
          <p>
            <span className="font-medium text-slate-800 dark:text-slate-200">Nama:</span> {profile?.displayName}
          </p>
          <p>
            <span className="font-medium text-slate-800 dark:text-slate-200">Status:</span> Menunggu penetapan kelas &amp; peran
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={refreshProfile}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Periksa Status</span>
          </button>
          <button
            type="button"
            onClick={signOut}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 glass-input border hover:bg-white/75 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-200 text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </div>
  );
}
