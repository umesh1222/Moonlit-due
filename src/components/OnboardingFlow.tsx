import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, Lock, Moon, ShieldCheck, WifiOff } from 'lucide-react';
import {
  AVATAR_OPTIONS,
  CHAT_LANGUAGE_LIST,
  CHAT_LANGUAGES,
  PERSONALITY_FLAVOR_LIST,
  RELATIONSHIP_MODE_LIST,
  RELATIONSHIP_MODES,
  SUGGESTED_COMPANION_NAMES,
  VALIDATION_LIMITS,
  type AvatarId,
  type ChatLanguage,
  type PersonalityFlavor,
  type RelationshipMode,
} from '../types';
import { CompanionAvatar } from './CompanionAvatar';
import { PWAInstallButton } from './PWAInstallButton';

interface OnboardingFlowProps {
  isAuthenticated: boolean;
  isOfflineGuest?: boolean;
  isOnline?: boolean;
  authLoading: boolean;
  defaultUserName: string;
  selectedMode: RelationshipMode;
  onModePreviewChange: (mode: RelationshipMode) => void;
  onSignIn: () => Promise<void>;
  onContinueOffline: () => void;
  onComplete: (data: {
    userName: string;
    companionName: string;
    relationshipMode: RelationshipMode;
    personalityFlavor: PersonalityFlavor;
    avatarId: AvatarId;
    chatLanguage: ChatLanguage;
  }) => Promise<void>;
}

export function OnboardingFlow({
  isAuthenticated,
  isOfflineGuest = false,
  isOnline = true,
  authLoading,
  defaultUserName,
  selectedMode,
  onModePreviewChange,
  onSignIn,
  onContinueOffline,
  onComplete,
}: OnboardingFlowProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [userName, setUserName] = useState(defaultUserName);
  const [companionName, setCompanionName] = useState('Maya');
  const [personalityFlavor, setPersonalityFlavor] = useState<PersonalityFlavor>('warm_listener');
  const [avatarId, setAvatarId] = useState<AvatarId>('cafe_warmth');
  const [chatLanguage, setChatLanguage] = useState<ChatLanguage>('tenglish');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeTheme = RELATIONSHIP_MODES[selectedMode];

  const handleStep1Continue = async () => {
    setError(null);
    if (!isAuthenticated && !isOfflineGuest) {
      if (!isOnline) {
        onContinueOffline();
        setStep(2);
        return;
      }
      setSubmitting(true);
      try {
        await onSignIn();
        setStep(2);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sign-in was cancelled.';
        setError(msg);
      } finally {
        setSubmitting(false);
      }
      return;
    }
    setStep(2);
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUser = userName.trim();
    const trimmedCompanion = companionName.trim();
    if (!trimmedUser) {
      setError('Tell her what she should call you.');
      return;
    }
    if (!trimmedCompanion) {
      setError('Pick a name for her before starting.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onComplete({
        userName: trimmedUser.slice(0, VALIDATION_LIMITS.MAX_NAME_LENGTH),
        companionName: trimmedCompanion.slice(0, VALIDATION_LIMITS.MAX_NAME_LENGTH),
        relationshipMode: selectedMode,
        personalityFlavor,
        avatarId,
        chatLanguage,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your setup. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <div className="relative z-10 flex flex-col h-full w-full px-6 pt-6 pb-8 overflow-y-auto chat-scroll">
      {/* Subtle step progress bar */}
      <div className="flex items-center justify-between mb-6 shrink-0">
        <div className="flex items-center gap-2 text-[#F5F3F7]">
          <Moon className="w-4 h-4 opacity-85" style={{ color: activeTheme.secondaryHex }} />
          <span className="text-sm font-semibold tracking-tight">Moonlit</span>
        </div>

        <div className="flex items-center gap-2.5">
          <PWAInstallButton variant="pill" mode={selectedMode} />
          <div className="flex items-center gap-2" aria-label={`Step ${step} of 3`}>
            {([1, 2, 3] as const).map((idx) => (
              <span
                key={idx}
                className="h-1 rounded-full transition-all duration-300"
                style={{
                  width: idx === step ? '24px' : '8px',
                  backgroundColor:
                    idx <= step ? activeTheme.secondaryHex : 'rgba(255, 255, 255, 0.14)',
                }}
              />
            ))}
          </div>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {step === 1 && (
          <motion.div
            key="step-1"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 flex flex-col justify-between py-2"
          >
            <div className="space-y-6 my-auto">
              <div className="space-y-3">
                <p
                  className="text-xs font-medium tracking-wide"
                  style={{ color: activeTheme.secondaryHex }}
                >
                  Private &amp; judgment-free
                </p>
                <h1 className="text-[28px] leading-[1.2] font-semibold tracking-tight text-[#F5F3F7] text-balance">
                  A quiet place to talk at your own pace.
                </h1>
                <p className="text-[15px] leading-relaxed text-[#9A94A6]">
                  No awkward pressure, no performance, and no audience. Just natural, real
                  conversation anytime of day designed to help you relax, feel heard, and get
                  comfortable being yourself.
                </p>
              </div>

              <div className="glass-surface rounded-2xl p-5 space-y-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-white/[0.06] flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4 text-[#F5F3F7]/80" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-[#F5F3F7]">
                      Completely confidential
                    </p>
                    <p className="text-xs leading-relaxed text-[#9A94A6]">
                      Your chats and saved memories stay locked to your private account and sync
                      quietly across your devices.
                    </p>
                  </div>
                </div>

                <div className="h-px bg-white/[0.06]" />

                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-white/[0.06] flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4 text-[#F5F3F7]/80" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-[#F5F3F7]">
                      Transparent AI companion
                    </p>
                    <p className="text-xs leading-relaxed text-[#9A94A6]">
                      Always patient, always yours to customize—switch dynamics, edit what she
                      remembers, or start fresh anytime.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-6">
              {!isOnline && (
                <div className="rounded-xl bg-amber-500/12 border border-amber-400/25 px-3.5 py-2.5 flex items-center gap-2 text-xs text-amber-200">
                  <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                  <span>You&apos;re offline — start privately on this device and cloud-sync later.</span>
                </div>
              )}

              {error && (
                <p className="text-xs text-rose-300 text-center bg-rose-500/10 border border-rose-400/20 rounded-xl px-3.5 py-2.5">
                  {error}
                </p>
              )}

              <button
                type="button"
                disabled={submitting || authLoading}
                onClick={handleStep1Continue}
                className="w-full min-h-[48px] px-5 py-3 rounded-2xl font-medium text-sm text-[#F5F3F7] flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                style={{
                  background: activeTheme.userBubbleGradient,
                  border: `1px solid ${activeTheme.userBubbleBorder}`,
                  boxShadow: `0 8px 28px -8px ${activeTheme.glowRgba}`,
                }}
              >
                <span>
                  {submitting
                    ? 'Connecting...'
                    : isAuthenticated || isOfflineGuest
                      ? 'Set the vibe'
                      : isOnline
                        ? 'Continue with Google'
                        : 'Continue offline on this device'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {!isAuthenticated && !isOfflineGuest && isOnline && (
                <button
                  type="button"
                  disabled={submitting || authLoading}
                  onClick={() => {
                    setError(null);
                    onContinueOffline();
                    setStep(2);
                  }}
                  className="w-full min-h-[42px] px-4 py-2 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer"
                >
                  Or continue offline on this device
                </button>
              )}

              <p className="text-[11px] text-center text-[#9A94A6]/80">
                Works both online (cloud-synced) and offline (saved locally on your device).
              </p>
            </div>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div
            key="step-2"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 flex flex-col justify-between"
          >
            <div className="space-y-4">
              <div className="space-y-1.5">
                <h2 className="text-2xl font-semibold tracking-tight text-[#F5F3F7] text-balance">
                  Choose the dynamic
                </h2>
                <p className="text-sm text-[#9A94A6]">
                  Pick what feels most comfortable right now. You can change this anytime.
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                {RELATIONSHIP_MODE_LIST.map((mode) => {
                  const isSelected = selectedMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onModePreviewChange(mode.id)}
                      className="w-full text-left rounded-2xl p-4 transition-all duration-300 cursor-pointer relative overflow-hidden"
                      style={{
                        background: isSelected
                          ? 'rgba(255, 255, 255, 0.08)'
                          : 'rgba(255, 255, 255, 0.035)',
                        border: isSelected
                          ? `1px solid ${mode.badgeBorder}`
                          : '1px solid rgba(255, 255, 255, 0.07)',
                        boxShadow: isSelected ? `0 8px 24px -10px ${mode.glowRgba}` : 'none',
                      }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: mode.accentHex }}
                            />
                            <span className="text-[15px] font-semibold text-[#F5F3F7]">
                              {mode.label}
                            </span>
                          </div>
                          <p className="text-xs text-[#9A94A6] pl-4">{mode.tagline}</p>
                        </div>

                        <div
                          className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 transition-colors"
                          style={{
                            backgroundColor: isSelected
                              ? mode.accentHex
                              : 'rgba(255, 255, 255, 0.08)',
                          }}
                        >
                          {isSelected && <Check className="w-3 h-3 text-white" />}
                        </div>
                      </div>

                      <p className="mt-2.5 pl-4 text-xs leading-relaxed text-[#F5F3F7]/80 italic">
                        {mode.previewText}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-3 pt-6">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[48px] min-w-[48px] rounded-2xl glass-surface flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer"
                aria-label="Back to welcome"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="flex-1 min-h-[48px] px-5 py-3 rounded-2xl font-medium text-sm text-[#F5F3F7] flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98] cursor-pointer"
                style={{
                  background: activeTheme.userBubbleGradient,
                  border: `1px solid ${activeTheme.userBubbleBorder}`,
                  boxShadow: `0 8px 28px -8px ${activeTheme.glowRgba}`,
                }}
              >
                <span>Personalize</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}

        {step === 3 && (
          <motion.form
            key="step-3"
            onSubmit={handleFinish}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 flex flex-col justify-between"
          >
            <div className="space-y-5">
              <div className="space-y-1">
                <h2 className="text-2xl font-semibold tracking-tight text-[#F5F3F7] text-balance">
                  Make it feel natural
                </h2>
                <p className="text-sm text-[#9A94A6]">
                  Choose who you&apos;re texting with and how she should greet you.
                </p>
              </div>

              {/* Avatar picker */}
              <div className="space-y-2.5">
                <label className="block text-xs font-medium text-[#9A94A6]">
                  Choose her portrait
                </label>
                <div className="grid grid-cols-5 gap-2.5">
                  {AVATAR_OPTIONS.map((option) => {
                    const selected = avatarId === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setAvatarId(option.id)}
                        className="flex flex-col items-center gap-1.5 group cursor-pointer focus:outline-none"
                        aria-label={`Select ${option.label} portrait`}
                        aria-pressed={selected}
                      >
                        <div
                          className={`rounded-full p-0.5 transition-transform duration-200 ${
                            selected ? 'scale-105' : 'opacity-70 group-hover:opacity-100'
                          }`}
                          style={{
                            boxShadow: selected
                              ? `0 0 0 2px ${activeTheme.secondaryHex}, 0 6px 16px -4px ${activeTheme.glowRgba}`
                              : '0 0 0 1px rgba(255,255,255,0.1)',
                          }}
                        >
                          <CompanionAvatar avatarId={option.id} name={companionName} size="lg" />
                        </div>
                        <span
                          className={`text-[10px] truncate max-w-full transition-colors ${
                            selected ? 'text-[#F5F3F7] font-medium' : 'text-[#9A94A6]'
                          }`}
                        >
                          {option.label.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Names */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="user-name" className="block text-xs font-medium text-[#9A94A6]">
                    Your name
                  </label>
                  <input
                    id="user-name"
                    type="text"
                    value={userName}
                    maxLength={VALIDATION_LIMITS.MAX_NAME_LENGTH}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="e.g. Sam"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/[0.09] text-sm text-[#F5F3F7] placeholder:text-[#9A94A6]/50 focus:outline-none focus:border-white/30 transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="companion-name"
                    className="block text-xs font-medium text-[#9A94A6]"
                  >
                    Her name
                  </label>
                  <input
                    id="companion-name"
                    type="text"
                    value={companionName}
                    maxLength={VALIDATION_LIMITS.MAX_NAME_LENGTH}
                    onChange={(e) => setCompanionName(e.target.value)}
                    placeholder="e.g. Maya"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/[0.09] text-sm text-[#F5F3F7] placeholder:text-[#9A94A6]/50 focus:outline-none focus:border-white/30 transition-colors"
                  />
                </div>
              </div>

              {/* Quick companion name suggestions */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-[#9A94A6] mr-1">Suggestions:</span>
                {SUGGESTED_COMPANION_NAMES.map((name) => {
                  const active = companionName.trim().toLowerCase() === name.toLowerCase();
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setCompanionName(name)}
                      className="px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer"
                      style={{
                        backgroundColor: active
                          ? activeTheme.badgeBg
                          : 'rgba(255, 255, 255, 0.05)',
                        color: active ? activeTheme.badgeText : '#9A94A6',
                        border: active
                          ? `1px solid ${activeTheme.badgeBorder}`
                          : '1px solid rgba(255, 255, 255, 0.06)',
                      }}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>

              {/* Personality flavor */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#9A94A6]">
                  Her personality
                </label>
                <div className="space-y-2">
                  {PERSONALITY_FLAVOR_LIST.map((flavor) => {
                    const selected = personalityFlavor === flavor.id;
                    return (
                      <button
                        key={flavor.id}
                        type="button"
                        onClick={() => setPersonalityFlavor(flavor.id)}
                        className="w-full text-left px-3.5 py-3 rounded-xl transition-all duration-200 cursor-pointer flex items-center justify-between gap-3"
                        style={{
                          background: selected
                            ? 'rgba(255, 255, 255, 0.08)'
                            : 'rgba(255, 255, 255, 0.035)',
                          border: selected
                            ? `1px solid ${activeTheme.badgeBorder}`
                            : '1px solid rgba(255, 255, 255, 0.07)',
                        }}
                      >
                        <div>
                          <p className="text-sm font-medium text-[#F5F3F7]">{flavor.label}</p>
                          <p className="text-xs text-[#9A94A6] mt-0.5">{flavor.description}</p>
                        </div>
                        <div
                          className="w-4 h-4 rounded-full shrink-0 flex items-center justify-center"
                          style={{
                            backgroundColor: selected
                              ? activeTheme.accentHex
                              : 'rgba(255, 255, 255, 0.08)',
                          }}
                        >
                          {selected && <Check className="w-2.5 h-2.5 text-white" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Chat Language */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#9A94A6]">
                  Chat language
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {CHAT_LANGUAGE_LIST.map((lang) => {
                    const selected = chatLanguage === lang.id;
                    return (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => setChatLanguage(lang.id)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        style={{
                          backgroundColor: selected
                            ? activeTheme.badgeBg
                            : 'rgba(255, 255, 255, 0.04)',
                          color: selected ? activeTheme.badgeText : '#9A94A6',
                          border: selected
                            ? `1px solid ${activeTheme.badgeBorder}`
                            : '1px solid rgba(255, 255, 255, 0.07)',
                        }}
                      >
                        {lang.shortLabel}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#9A94A6] leading-relaxed">
                  {CHAT_LANGUAGES[chatLanguage].description}{' '}
                  <span className="text-[#F5F3F7]/75 italic">
                    {CHAT_LANGUAGES[chatLanguage].sample}
                  </span>
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-6">
              {error && (
                <p className="text-xs text-rose-300 text-center bg-rose-500/10 border border-rose-400/20 rounded-xl px-3.5 py-2.5">
                  {error}
                </p>
              )}

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  disabled={submitting}
                  className="min-h-[48px] min-w-[48px] rounded-2xl glass-surface flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer"
                  aria-label="Back to dynamic selection"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[48px] px-5 py-3 rounded-2xl font-medium text-sm text-[#F5F3F7] flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                  style={{
                    background: activeTheme.userBubbleGradient,
                    border: `1px solid ${activeTheme.userBubbleBorder}`,
                    boxShadow: `0 8px 28px -8px ${activeTheme.glowRgba}`,
                  }}
                >
                  <span>{submitting ? 'Setting the room...' : `Start chatting with ${companionName.trim() || 'her'}`}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
