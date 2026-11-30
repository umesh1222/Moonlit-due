import { AnimatePresence, motion } from 'motion/react';
import { Compass, RefreshCw, X } from 'lucide-react';
import {
  RELATIONSHIP_MODES,
  type ConversationInsights,
  type RelationshipMode,
} from '../types';

interface InsightsModalProps {
  open: boolean;
  mode: RelationshipMode;
  loading: boolean;
  error: string | null;
  insights: ConversationInsights | null;
  userMessageCount: number;
  onClose: () => void;
  onRefresh: () => void;
}

export function InsightsModal({
  open,
  mode,
  loading,
  error,
  insights,
  userMessageCount,
  onClose,
  onRefresh,
}: InsightsModalProps) {
  const theme = RELATIONSHIP_MODES[mode];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="insights-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] max-h-[85dvh] overflow-y-auto chat-scroll rounded-3xl glass-surface-strong p-6 space-y-5 shadow-2xl"
            style={{
              boxShadow: `0 24px 60px -20px rgba(0, 0, 0, 0.8), 0 0 40px -18px ${theme.glowRgba}`,
            }}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Compass className="w-4 h-4" style={{ color: theme.secondaryHex }} />
                  <span className="text-xs font-medium text-[#9A94A6]">
                    Private reflection
                  </span>
                </div>
                <h2
                  id="insights-title"
                  className="text-lg font-semibold tracking-tight text-[#F5F3F7]"
                >
                  Conversation Insights
                </h2>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer"
                aria-label="Close conversation insights"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#9A94A6]">
              Only visible here—never mentioned in your chat. A quiet look at what&apos;s working
              naturally for you.
            </p>

            {/* Body */}
            {userMessageCount < 2 ? (
              <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-5 text-center space-y-2">
                <p className="text-sm font-medium text-[#F5F3F7]">
                  Chat a little first
                </p>
                <p className="text-xs leading-relaxed text-[#9A94A6]">
                  Send a couple of messages at your own pace, then check back here whenever you
                  want gentle feedback.
                </p>
              </div>
            ) : loading ? (
              <div className="space-y-3 py-4">
                <div className="h-4 w-2/3 rounded-lg bg-white/[0.07] animate-pulse" />
                <div className="h-16 w-full rounded-2xl bg-white/[0.05] animate-pulse" />
                <div className="h-16 w-full rounded-2xl bg-white/[0.05] animate-pulse" />
                <p className="text-xs text-center text-[#9A94A6] pt-2">
                  Reading over your recent chats...
                </p>
              </div>
            ) : error ? (
              <div className="rounded-2xl bg-rose-500/10 border border-rose-400/20 p-4 space-y-3">
                <p className="text-xs text-rose-200 leading-relaxed">{error}</p>
                <button
                  type="button"
                  onClick={onRefresh}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-[#F5F3F7] transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Try again</span>
                </button>
              </div>
            ) : insights ? (
              <div className="space-y-4">
                {/* What you did well */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-[#F5F3F7]/90">
                    What you did well
                  </h3>
                  <div className="space-y-2">
                    {insights.highlights.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-2xl bg-white/[0.04] border border-white/[0.07] px-4 py-3 text-[13px] leading-relaxed text-[#F5F3F7]/90"
                      >
                        {item}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Gentle tips */}
                {insights.gentleTips.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-[#F5F3F7]/90">
                      Natural tips for real-world chats
                    </h3>
                    <div className="space-y-2">
                      {insights.gentleTips.map((tip, idx) => (
                        <div
                          key={idx}
                          className="rounded-2xl px-4 py-3 text-[13px] leading-relaxed text-[#F5F3F7]/90"
                          style={{
                            backgroundColor: theme.badgeBg,
                            border: `1px solid ${theme.badgeBorder}`,
                          }}
                        >
                          {tip}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Encouragement */}
                <p className="text-xs leading-relaxed text-[#9A94A6] pt-1">
                  {insights.encouragement}
                </p>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={onRefresh}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Refresh reflection</span>
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[40px] px-4 rounded-xl text-xs font-medium text-[#F5F3F7] transition-colors cursor-pointer"
                    style={{
                      background: theme.userBubbleGradient,
                      border: `1px solid ${theme.userBubbleBorder}`,
                    }}
                  >
                    Back to chat
                  </button>
                </div>
              </div>
            ) : null}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
