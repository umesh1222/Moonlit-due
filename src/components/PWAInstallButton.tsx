import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { RELATIONSHIP_MODES, type RelationshipMode } from '../types';

interface PWAInstallButtonProps {
  variant?: 'icon' | 'pill' | 'card';
  mode?: RelationshipMode;
}

export function PWAInstallButton({
  variant = 'pill',
  mode = 'stranger',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const theme = RELATIONSHIP_MODES[mode];

  // Already running in installed standalone PWA mode
  if (isInstalled) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  // For compact header/onboarding buttons, show only when browser supports install prompt or iOS
  if (variant !== 'card' && !isInstallable && !isIOS) {
    return null;
  }

  return (
    <>
      {variant === 'icon' && (
        <button
          type="button"
          onClick={() => void handleAction()}
          className="min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer shrink-0"
          aria-label="Install Moonlit app for offline use"
          title="Install Moonlit App"
        >
          <Download className="w-[16px] h-[16px]" />
        </button>
      )}

      {variant === 'pill' && (
        <button
          type="button"
          onClick={() => void handleAction()}
          className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-xl text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          style={{
            backgroundColor: theme.badgeBg,
            color: theme.badgeText,
            border: `1px solid ${theme.badgeBorder}`,
          }}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{isIOS && !isInstallable ? 'Install on iOS' : 'Install App'}</span>
        </button>
      )}

      {variant === 'card' && (
        <button
          type="button"
          onClick={() => void handleAction()}
          className="w-full rounded-2xl p-3.5 flex items-center justify-between gap-3 bg-white/[0.04] hover:bg-white/[0.07] border border-white/[0.08] transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/[0.07] flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" style={{ color: theme.secondaryHex }} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#F5F3F7] truncate">
                Install Moonlit for Offline
              </p>
              <p className="text-[11px] text-[#9A94A6] truncate">
                {isInstallable
                  ? 'Add to home screen for instant offline access'
                  : isIOS
                    ? 'Add to iPhone / iPad home screen'
                    : 'Use like a native app even without internet'}
              </p>
            </div>
          </div>
          <span
            className="text-xs font-medium shrink-0"
            style={{ color: theme.badgeText }}
          >
            {isInstallable ? 'Install' : 'How'}
          </span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setShowGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Install Moonlit"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[#15111F] border border-white/[0.1] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#F5F3F7]">
                  {isIOS ? 'Install on iPhone / iPad' : 'Install Moonlit App'}
                </h3>
                <p className="text-xs text-[#9A94A6] mt-0.5">
                  Launch full-screen and chat offline anytime
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-[#F5F3F7]/85 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white/[0.08] flex items-center justify-center text-[11px] font-semibold shrink-0">
                    1
                  </span>
                  <span>
                    Tap the <strong className="text-white inline-flex items-center gap-1">Share <Share className="w-3 h-3 inline" /></strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white/[0.08] flex items-center justify-center text-[11px] font-semibold shrink-0">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white/[0.08] flex items-center justify-center text-[11px] font-semibold shrink-0">
                    3
                  </span>
                  <span>
                    Open <strong className="text-white">Moonlit</strong> from your home screen—it works both online and offline.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-[#F5F3F7]/85 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white/[0.08] flex items-center justify-center text-[11px] font-semibold shrink-0">
                    1
                  </span>
                  <span>
                    Open Moonlit in its own browser tab (Chrome, Edge, Brave, or Android browser).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white/[0.08] flex items-center justify-center text-[11px] font-semibold shrink-0">
                    2
                  </span>
                  <span>
                    Tap the <strong className="text-white">Install</strong> icon in the address bar or browser menu (<strong className="text-white">Add to Home screen</strong> / <strong className="text-white">Install app</strong>).
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] rounded-xl text-xs font-medium text-[#F5F3F7] cursor-pointer transition-opacity hover:opacity-95"
              style={{
                background: theme.userBubbleGradient,
                border: `1px solid ${theme.userBubbleBorder}`,
              }}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
