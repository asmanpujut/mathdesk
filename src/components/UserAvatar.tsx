import { useEffect, useState } from 'react';

interface UserAvatarProps {
  photoUrl?: string | null;
  name?: string | null;
  size?: 'sm' | 'md' | 'lg';
}

export function isValidPhotoUrl(url: string): boolean {
  const clean = url.trim();
  if (!clean) return true;
  return /^https?:\/\/.+/.test(clean);
}

export function UserAvatar({ photoUrl, name, size = 'md' }: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const cleanUrl = (photoUrl || '').trim();
  const canShowImg = cleanUrl.length > 0 && /^https?:\/\/.+/.test(cleanUrl) && !imgFailed;

  useEffect(() => {
    setImgFailed(false);
  }, [cleanUrl]);

  const initials = (name || 'G')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'G';

  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 rounded-xl text-xs'
      : size === 'lg'
      ? 'w-20 h-20 rounded-2xl text-2xl'
      : 'w-14 h-14 rounded-2xl text-lg';

  if (canShowImg) {
    return (
      <img
        src={cleanUrl}
        alt={`Foto profil ${name || 'pengguna'}`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} object-cover shrink-0 border border-white/75 dark:border-white/20 shadow-sm bg-slate-200/60 dark:bg-slate-800/60`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} bg-gradient-to-br from-amber-300 via-amber-400 to-amber-500 text-navy-950 dark:text-zinc-950 font-display font-bold flex items-center justify-center shrink-0 shadow-sm`}
    >
      {initials}
    </div>
  );
}
