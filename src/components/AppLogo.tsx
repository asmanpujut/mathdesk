import { Sigma } from 'lucide-react';
import { useEffect, useState } from 'react';

export function isValidLogoUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

interface AppLogoProps {
  logoUrl?: string;
  appName: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AppLogoProps['size']>, { box: string; icon: string }> = {
  sm: { box: 'w-8 h-8 rounded-lg', icon: 'w-4 h-4' },
  md: { box: 'w-10 h-10 rounded-xl', icon: 'w-5 h-5' },
  lg: { box: 'w-12 h-12 rounded-xl', icon: 'w-6 h-6' },
};

export function AppLogo({ logoUrl = '', appName, size = 'sm', className = '' }: AppLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const cleanUrl = logoUrl.trim();
  const canRenderImg = cleanUrl.length > 0 && isValidLogoUrl(cleanUrl) && !imgFailed;
  const dims = SIZE_CLASSES[size];

  useEffect(() => {
    setImgFailed(false);
  }, [cleanUrl]);

  if (canRenderImg) {
    return (
      <div
        className={`${dims.box} bg-white/85 dark:bg-slate-900/80 border border-slate-300/50 dark:border-slate-700/60 overflow-hidden flex items-center justify-center shrink-0 p-1 ${className}`}
      >
        <img
          src={cleanUrl}
          alt={`Logo ${appName}`}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
          loading="eager"
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dims.box} bg-gradient-to-br from-amber-300 via-amber-400 to-amber-500 text-navy-950 dark:text-zinc-950 flex items-center justify-center shrink-0 shadow-sm ${className}`}
    >
      <Sigma className={dims.icon} strokeWidth={2.4} />
    </div>
  );
}
