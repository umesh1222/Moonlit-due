import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, WifiOff } from 'lucide-react';

interface ConnectivityBannerProps {
  isOnline: boolean;
  justReconnected: boolean;
  offlineText?: string;
  reconnectedText?: string;
}

export function ConnectivityBanner({
  isOnline,
  justReconnected,
  offlineText = 'Offline mode · Local companion active — syncs when online',
  reconnectedText = 'Back online · Synced with cloud',
}: ConnectivityBannerProps) {
  const showOffline = !isOnline;
  const showReconnected = isOnline && justReconnected;

  return (
    <AnimatePresence>
      {(showOffline || showReconnected) && (
        <motion.div
          key={showOffline ? 'offline' : 'reconnected'}
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.2 }}
          className="shrink-0 overflow-hidden relative z-20"
        >
          <div
            className={`px-4 py-2 flex items-center justify-center gap-2 text-[11px] font-medium border-b ${
              showOffline
                ? 'bg-amber-500/12 border-amber-400/20 text-amber-200/95'
                : 'bg-emerald-500/12 border-emerald-400/20 text-emerald-200/95'
            }`}
            role="status"
            aria-live="polite"
          >
            {showOffline ? (
              <>
                <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                <span className="truncate">{offlineText}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                <span className="truncate">{reconnectedText}</span>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
