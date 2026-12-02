import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUp,
  BarChart3,
  Check,
  CheckCheck,
  Clock,
  Lightbulb,
  MessagesSquare,
  Phone,
  RefreshCw,
  SlidersHorizontal,
  Video,
  X,
} from 'lucide-react';
import {
  RELATIONSHIP_MODES,
  VALIDATION_LIMITS,
  type ChatMessage,
  type UserProfile,
} from '../types';
import { CompanionAvatar } from './CompanionAvatar';
import { ConnectivityBanner } from './ConnectivityBanner';
import { PWAInstallButton } from './PWAInstallButton';
import { getConversationHeaderLabel } from '../lib/timeContext';

interface ChatViewProps {
  profile: UserProfile;
  messages: ChatMessage[];
  isTyping: boolean;
  replyIdeas: string[];
  chatError: string | null;
  onSendMessage: (text: string) => void;
  onDismissReplyIdeas: () => void;
  onRetryLastError: () => void;
  onOpenDrawer: () => void;
  onOpenPeopleMessenger: () => void;
  onStartAiCall: (callType: 'audio' | 'video') => void;
  isAdmin?: boolean;
  onOpenAdminDashboard?: () => void;
  hasPeopleActivity?: boolean;
  isOnline?: boolean;
  justReconnected?: boolean;
  isOfflineGuest?: boolean;
}

function formatMessageTime(ms: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function ChatView({
  profile,
  messages,
  isTyping,
  replyIdeas,
  chatError,
  onSendMessage,
  onDismissReplyIdeas,
  onRetryLastError,
  onOpenDrawer,
  onOpenPeopleMessenger,
  onStartAiCall,
  isAdmin = false,
  onOpenAdminDashboard,
  hasPeopleActivity = false,
  isOnline = true,
  justReconnected = false,
  isOfflineGuest = false,
}: ChatViewProps) {
  const [draft, setDraft] = useState('');
  const [showIdeasManually, setShowIdeasManually] = useState(true);
  const [offlineHint, setOfflineHint] = useState<string | null>(null);
  const [headerTimeLabel, setHeaderTimeLabel] = useState<string>(() => getConversationHeaderLabel());
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const theme = RELATIONSHIP_MODES[profile.relationshipMode];

  // Keep the date & time-of-day header fresh if the user stays in chat across time boundaries
  useEffect(() => {
    const id = setInterval(() => {
      setHeaderTimeLabel(getConversationHeaderLabel());
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  // Auto-scroll to latest message or typing indicator
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages.length, isTyping, replyIdeas.length]);

  // Re-open reply ideas gently whenever fresh ideas arrive
  useEffect(() => {
    if (replyIdeas.length > 0) {
      setShowIdeasManually(true);
    }
  }, [replyIdeas]);

  // Auto-resize composer textarea cleanly
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = '0px';
    const nextHeight = Math.min(ta.scrollHeight, 108);
    ta.style.height = `${Math.max(nextHeight, 24)}px`;
  }, [draft]);

  const handleSend = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setDraft('');
    onSendMessage(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const visibleIdeas =
    showIdeasManually && !isTyping && draft.trim().length === 0 && replyIdeas.length > 0;

  return (
    <div className="relative z-10 flex flex-col h-full w-full">
      {/* Minimal Intimate Top Header */}
      <header className="h-[64px] shrink-0 px-4 flex items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0E0C12]/55 backdrop-blur-xl relative z-20">
        <div className="flex items-center gap-3 min-w-0">
          <CompanionAvatar
            avatarId={profile.avatarId}
            name={profile.companionName}
            size="md"
            showOnlineDot={isOnline}
            ringColor={theme.ringColor}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-[15px] font-semibold text-[#F5F3F7] truncate">
                {profile.companionName}
              </h1>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap shrink-0 transition-colors duration-500"
                style={{
                  backgroundColor: theme.badgeBg,
                  color: theme.badgeText,
                  border: `1px solid ${theme.badgeBorder}`,
                }}
              >
                {theme.shortLabel}
              </span>
            </div>

            <div className="h-4 flex items-center">
              {isTyping ? (
                <span
                  className="text-xs font-medium transition-colors"
                  style={{ color: theme.secondaryHex }}
                >
                  typing...
                </span>
              ) : isOnline ? (
                <span className="text-xs text-[#9A94A6]">Online</span>
              ) : (
                <span className="text-xs text-amber-300/90">Offline · Local mode</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <PWAInstallButton variant="icon" mode={profile.relationshipMode} />

          <button
            type="button"
            onClick={() => {
              if (!isOnline) {
                setOfflineHint('Live voice calls need internet — you can keep texting offline anytime.');
                return;
              }
              setOfflineHint(null);
              onStartAiCall('audio');
            }}
            className={`min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer shrink-0 ${
              !isOnline ? 'opacity-45' : ''
            }`}
            aria-label={`Voice call ${profile.companionName}`}
            title={isOnline ? 'AI Voice Call' : 'Voice Call (Needs internet)'}
          >
            <Phone className="w-[16px] h-[16px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isOnline) {
                setOfflineHint('Live video calls need internet — you can keep texting offline anytime.');
                return;
              }
              setOfflineHint(null);
              onStartAiCall('video');
            }}
            className={`min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer shrink-0 ${
              !isOnline ? 'opacity-45' : ''
            }`}
            aria-label={`Video call ${profile.companionName}`}
            title={isOnline ? 'AI Video Call' : 'Video Call (Needs internet)'}
          >
            <Video className="w-[16px] h-[16px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (isOfflineGuest) {
                setOfflineHint('Sign in with Google in Settings (when online) to message friends in Direct Messages.');
                return;
              }
              setOfflineHint(null);
              onOpenPeopleMessenger();
            }}
            className={`relative min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer shrink-0 ${
              isOfflineGuest ? 'opacity-50' : ''
            }`}
            aria-label="Open Direct Messages with people"
            title="Direct Messages (People)"
          >
            <MessagesSquare className="w-[16px] h-[16px]" />
            {hasPeopleActivity && (
              <span
                className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full ring-2 ring-[#14111B]"
                style={{ backgroundColor: theme.accentHex }}
              />
            )}
          </button>

          {isAdmin && onOpenAdminDashboard && (
            <button
              type="button"
              onClick={onOpenAdminDashboard}
              className="min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] flex items-center justify-center text-[#F5F3F7] transition-colors cursor-pointer shrink-0"
              aria-label="Open Owner Member Dashboard"
              title="Owner Member Dashboard"
            >
              <BarChart3 className="w-[16px] h-[16px]" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenDrawer}
            className="min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer shrink-0"
            aria-label="Open memories and settings"
            title="Memories & Settings"
          >
            <SlidersHorizontal className="w-[16px] h-[16px]" />
          </button>
        </div>
      </header>

      <ConnectivityBanner
        isOnline={isOnline}
        justReconnected={justReconnected}
        offlineText={
          isOfflineGuest
            ? 'Offline mode · Private local companion on this device'
            : 'Offline mode · Local companion active — auto-syncs when online'
        }
        reconnectedText={
          isOfflineGuest
            ? 'Back online · Sign in from Settings anytime to cloud-sync'
            : 'Back online · Synced with cloud'
        }
      />

      {offlineHint && (
        <div className="px-4 pt-2 shrink-0 relative z-20">
          <div className="rounded-xl bg-white/[0.06] border border-white/[0.1] px-3.5 py-2 flex items-center justify-between gap-2">
            <p className="text-[11px] text-[#F5F3F7]/90 leading-snug">{offlineHint}</p>
            <button
              type="button"
              onClick={() => setOfflineHint(null)}
              className="p-1 text-[#9A94A6] hover:text-[#F5F3F7] cursor-pointer shrink-0"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Scrollable Conversation Stream */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto chat-scroll px-4 pt-5 pb-3 space-y-2.5"
      >
        <div className="text-center pb-3">
          <span className="text-[11px] text-[#9A94A6]/75">
            {headerTimeLabel}
          </span>
        </div>

        <AnimatePresence initial={false}>
          {messages.map((msg, idx) => {
            const isUser = msg.sender === 'user';
            const prevMsg = idx > 0 ? messages[idx - 1] : null;
            const nextMsg = idx < messages.length - 1 ? messages[idx + 1] : null;
            const isGroupedWithPrev = prevMsg?.sender === msg.sender;
            const isLastInGroup = nextMsg?.sender !== msg.sender;
            const bubbleTheme = RELATIONSHIP_MODES[msg.modeAtTime] ?? theme;

            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'} ${
                  isGroupedWithPrev ? 'mt-1' : 'mt-3'
                }`}
              >
                {!isUser && (
                  <div className="w-7 shrink-0">
                    {isLastInGroup && (
                      <CompanionAvatar
                        avatarId={profile.avatarId}
                        name={profile.companionName}
                        size="sm"
                      />
                    )}
                  </div>
                )}

                <div
                  className={`flex flex-col max-w-[79%] ${
                    isUser ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`px-4 py-2.5 text-[15px] leading-[1.48] text-[#F5F3F7] break-words transition-all duration-500 ${
                      isUser
                        ? isLastInGroup
                          ? 'rounded-[20px] rounded-br-[6px]'
                          : 'rounded-[20px]'
                        : isLastInGroup
                          ? 'rounded-[20px] rounded-bl-[6px]'
                          : 'rounded-[20px]'
                    }`}
                    style={
                      isUser
                        ? {
                            background: bubbleTheme.userBubbleGradient,
                            border: `1px solid ${bubbleTheme.userBubbleBorder}`,
                          }
                        : {
                            backgroundColor: '#1C1924',
                            border: '1px solid rgba(255, 255, 255, 0.06)',
                          }
                    }
                  >
                    {msg.text}
                  </div>

                  {isLastInGroup && (
                    <div
                      className={`flex items-center gap-1 mt-1 px-1 text-[10px] text-[#9A94A6]/80 ${
                        isUser ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      <span>{formatMessageTime(msg.createdAtMs)}</span>
                      {isUser &&
                        (!isOnline && !isOfflineGuest && msg.pendingSync ? (
                          <Clock className="w-3 h-3 text-amber-300/80" aria-label="Queued to sync" />
                        ) : msg.read ? (
                          <CheckCheck
                            className="w-3 h-3"
                            style={{ color: theme.secondaryHex }}
                            aria-label="Read"
                          />
                        ) : (
                          <Check className="w-3 h-3 text-[#9A94A6]/70" aria-label="Sent" />
                        ))}
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {/* Typing indicator bubble */}
        <AnimatePresence>
          {isTyping && (
            <motion.div
              key="typing-indicator"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.18 }}
              className="flex items-end gap-2 pt-2"
              aria-live="polite"
              aria-label={`${profile.companionName} is typing`}
            >
              <div className="w-7 shrink-0">
                <CompanionAvatar
                  avatarId={profile.avatarId}
                  name={profile.companionName}
                  size="sm"
                />
              </div>
              <div className="px-4 py-3.5 rounded-[20px] rounded-bl-[6px] bg-[#1C1924] border border-white/[0.06] flex items-center gap-1.5">
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[#9A94A6] animate-typing-dot"
                  style={{ animationDelay: '0ms' }}
                />
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[#9A94A6] animate-typing-dot"
                  style={{ animationDelay: '180ms' }}
                />
                <span
                  className="w-1.5 h-1.5 rounded-full bg-[#9A94A6] animate-typing-dot"
                  style={{ animationDelay: '360ms' }}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Inline error banner */}
        {chatError && (
          <div className="pt-2">
            <div className="rounded-2xl bg-rose-500/10 border border-rose-400/20 px-4 py-3 flex items-center justify-between gap-3">
              <p className="text-xs text-rose-200 leading-relaxed">{chatError}</p>
              <button
                type="button"
                onClick={onRetryLastError}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-[#F5F3F7] shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Optional Quiet Reply Ideas */}
      <AnimatePresence>
        {visibleIdeas && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.2 }}
            className="px-4 pb-2 shrink-0"
          >
            <div className="flex items-center justify-between mb-1.5 px-1">
              <span className="text-[11px] text-[#9A94A6]/85">Quiet reply ideas</span>
              <button
                type="button"
                onClick={() => {
                  setShowIdeasManually(false);
                  onDismissReplyIdeas();
                }}
                className="p-1 text-[#9A94A6]/70 hover:text-[#F5F3F7] transition-colors cursor-pointer"
                aria-label="Hide reply ideas"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {replyIdeas.map((idea, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSendMessage(idea)}
                  className="text-left px-3 py-2 rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-[#F5F3F7]/90 leading-snug transition-colors cursor-pointer"
                >
                  {idea}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Clean Floating Message Input Bar */}
      <div className="px-3.5 pb-4 pt-2 shrink-0">
        <div className="glass-surface rounded-[26px] pl-3 pr-2 py-1.5 flex items-end gap-2 shadow-lg">
          {replyIdeas.length > 0 && !visibleIdeas && !isTyping && (
            <button
              type="button"
              onClick={() => setShowIdeasManually(true)}
              className="min-w-[38px] min-h-[38px] mb-0.5 rounded-full flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
              aria-label="Show quiet reply ideas"
              title="Quiet reply ideas"
            >
              <Lightbulb className="w-4 h-4" />
            </button>
          )}

          <textarea
            ref={textareaRef}
            rows={1}
            value={draft}
            maxLength={VALIDATION_LIMITS.MAX_MESSAGE_LENGTH}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Message ${profile.companionName}...`}
            className="flex-1 bg-transparent py-2.5 pl-1 text-[15px] leading-snug text-[#F5F3F7] placeholder:text-[#9A94A6]/65 focus:outline-none resize-none max-h-[108px]"
            aria-label={`Message ${profile.companionName}`}
          />

          <button
            type="button"
            disabled={!draft.trim()}
            onClick={handleSend}
            className="min-w-[40px] min-h-[40px] mb-0.5 rounded-full flex items-center justify-center text-[#F5F3F7] transition-all duration-200 active:scale-95 disabled:opacity-30 cursor-pointer shrink-0"
            style={{
              background: draft.trim()
                ? theme.userBubbleGradient
                : 'rgba(255, 255, 255, 0.08)',
              border: draft.trim()
                ? `1px solid ${theme.userBubbleBorder}`
                : '1px solid rgba(255, 255, 255, 0.06)',
            }}
            aria-label="Send message"
          >
            <ArrowUp className="w-[18px] h-[18px]" />
          </button>
        </div>
      </div>
    </div>
  );
}
