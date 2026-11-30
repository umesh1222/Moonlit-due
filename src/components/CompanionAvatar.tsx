import { useState } from 'react';
import { getAvatarById, type AvatarId } from '../types';

interface CompanionAvatarProps {
  avatarId: AvatarId;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showOnlineDot?: boolean;
  ringColor?: string;
}

const SIZE_CLASSES: Record<NonNullable<CompanionAvatarProps['size']>, string> = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-16 h-16 text-lg',
};

export function CompanionAvatar({
  avatarId,
  name,
  size = 'md',
  showOnlineDot = false,
  ringColor,
}: CompanionAvatarProps) {
  const [failed, setFailed] = useState(false);
  const avatar = getAvatarById(avatarId);
  const initial = (name.trim()[0] || 'M').toUpperCase();

  return (
    <div className="relative shrink-0">
      <div
        className={`${SIZE_CLASSES[size]} rounded-full overflow-hidden flex items-center justify-center font-semibold text-[#F5F3F7] transition-shadow duration-500`}
        style={{
          background: avatar.fallbackGradient,
          boxShadow: ringColor ? `0 0 0 1.5px ${ringColor}` : '0 0 0 1px rgba(255,255,255,0.12)',
        }}
      >
        {!failed ? (
          <img
            src={avatar.src}
            alt={`${name} portrait (${avatar.label})`}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{initial}</span>
        )}
      </div>

      {showOnlineDot && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#14111B]"
          style={{
            boxShadow: '0 0 8px rgba(52, 211, 153, 0.85)',
          }}
        />
      )}
    </div>
  );
}
