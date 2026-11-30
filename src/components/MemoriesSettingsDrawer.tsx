import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  CloudUpload,
  Compass,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  AVATAR_OPTIONS,
  CHAT_LANGUAGE_LIST,
  CHAT_LANGUAGES,
  MEMORY_CATEGORY_LABELS,
  PERSONALITY_FLAVOR_LIST,
  RELATIONSHIP_MODE_LIST,
  RELATIONSHIP_MODES,
  VALIDATION_LIMITS,
  type AvatarId,
  type ChatLanguage,
  type CompanionGender,
  type MemoryCategory,
  type PersonalityFlavor,
  type RelationshipMode,
  type UserMemory,
  type UserProfile,
} from '../types';
import { CompanionAvatar } from './CompanionAvatar';
import { PWAInstallButton } from './PWAInstallButton';

interface MemoriesSettingsDrawerProps {
  open: boolean;
  profile: UserProfile;
  memories: UserMemory[];
  userEmail: string | null;
  onClose: () => void;
  onOpenInsights: () => void;
  onUpdatePersona: (
    updates: Partial<{
      userName: string;
      companionName: string;
      companionGender: CompanionGender;
      relationshipMode: RelationshipMode;
      personalityFlavor: PersonalityFlavor;
      avatarId: AvatarId;
      chatLanguage: ChatLanguage;
    }>,
  ) => Promise<void>;
  onAddMemory: (content: string, category: MemoryCategory) => Promise<void>;
  onEditMemory: (id: string, content: string, category: MemoryCategory) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onStartFresh: (clearMemories: boolean) => Promise<void>;
  onSignOut: () => Promise<void>;
  isOnline?: boolean;
  isOfflineGuest?: boolean;
  onUpgradeGuestToCloud?: () => Promise<void>;
}

const MEMORY_CATEGORIES: MemoryCategory[] = [
  'interest',
  'life_event',
  'goal',
  'preference',
  'mood',
];

export function MemoriesSettingsDrawer({
  open,
  profile,
  memories,
  userEmail,
  onClose,
  onOpenInsights,
  onUpdatePersona,
  onAddMemory,
  onEditMemory,
  onDeleteMemory,
  onStartFresh,
  onSignOut,
  isOnline = true,
  isOfflineGuest = false,
  onUpgradeGuestToCloud,
}: MemoriesSettingsDrawerProps) {
  const [activeTab, setActiveTab] = useState<'memories' | 'persona'>('memories');
  const [upgradingCloud, setUpgradingCloud] = useState(false);
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newMemoryCategory, setNewMemoryCategory] = useState<MemoryCategory>('interest');
  const [addingMemory, setAddingMemory] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [editingCategory, setEditingCategory] = useState<MemoryCategory>('interest');

  const [draftUserName, setDraftUserName] = useState(profile.userName);
  const [draftCompanionName, setDraftCompanionName] = useState(profile.companionName);
  const [savingNames, setSavingNames] = useState(false);
  const [namesSavedHint, setNamesSavedHint] = useState(false);

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [alsoClearMemories, setAlsoClearMemories] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  const theme = RELATIONSHIP_MODES[profile.relationshipMode];

  const handleAddMemorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newMemoryText.trim();
    if (!trimmed) return;
    setDrawerError(null);
    setAddingMemory(true);
    try {
      await onAddMemory(trimmed.slice(0, VALIDATION_LIMITS.MAX_MEMORY_LENGTH), newMemoryCategory);
      setNewMemoryText('');
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : 'Could not save memory.');
    } finally {
      setAddingMemory(false);
    }
  };

  const startEditing = (memory: UserMemory) => {
    setEditingId(memory.id);
    setEditingText(memory.content);
    setEditingCategory(memory.category);
  };

  const handleSaveEdit = async (id: string) => {
    const trimmed = editingText.trim();
    if (!trimmed) return;
    setDrawerError(null);
    try {
      await onEditMemory(id, trimmed.slice(0, VALIDATION_LIMITS.MAX_MEMORY_LENGTH), editingCategory);
      setEditingId(null);
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : 'Could not update memory.');
    }
  };

  const handleSaveNames = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = draftUserName.trim();
    const cleanCompanion = draftCompanionName.trim();
    if (!cleanUser || !cleanCompanion) return;
    setDrawerError(null);
    setSavingNames(true);
    try {
      await onUpdatePersona({
        userName: cleanUser.slice(0, VALIDATION_LIMITS.MAX_NAME_LENGTH),
        companionName: cleanCompanion.slice(0, VALIDATION_LIMITS.MAX_NAME_LENGTH),
      });
      setNamesSavedHint(true);
      setTimeout(() => setNamesSavedHint(false), 1800);
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : 'Could not update names.');
    } finally {
      setSavingNames(false);
    }
  };

  const handleConfirmReset = async () => {
    setDrawerError(null);
    setResetting(true);
    try {
      await onStartFresh(alsoClearMemories);
      setConfirmResetOpen(false);
      setAlsoClearMemories(false);
      onClose();
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : 'Could not reset conversation.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-sm"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Memories and settings"
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[390px] h-full bg-[#13101B]/95 backdrop-blur-2xl border-l border-white/[0.08] flex flex-col shadow-2xl"
          >
            {/* Top header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.07] shrink-0">
              <div>
                <h2 className="text-base font-semibold text-[#F5F3F7]">
                  Memories &amp; Settings
                </h2>
                <p className="text-xs text-[#9A94A6] mt-0.5">
                  Private space with {profile.companionName}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Optional Confidence Mode trigger + Install App for Offline */}
            <div className="px-5 pt-4 space-y-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenInsights();
                }}
                className="w-full rounded-2xl p-3.5 flex items-center justify-between gap-3 transition-all duration-200 hover:brightness-110 active:scale-[0.99] cursor-pointer text-left"
                style={{
                  backgroundColor: theme.badgeBg,
                  border: `1px solid ${theme.badgeBorder}`,
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-white/[0.08] flex items-center justify-center shrink-0">
                    <Compass className="w-4 h-4" style={{ color: theme.secondaryHex }} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F5F3F7] truncate">
                      Conversation Insights
                    </p>
                    <p className="text-[11px] text-[#9A94A6] truncate">
                      Optional private tips outside the chat
                    </p>
                  </div>
                </div>
                <span
                  className="text-xs font-medium shrink-0"
                  style={{ color: theme.badgeText }}
                >
                  Open
                </span>
              </button>

              <PWAInstallButton variant="card" mode={profile.relationshipMode} />
            </div>

            {/* Quick Chat Language Selector */}
            <div className="px-5 pt-3.5 shrink-0 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#9A94A6]">
                  Chat language
                </span>
                <span className="text-[11px] text-[#F5F3F7]/80">
                  {CHAT_LANGUAGES[profile.chatLanguage ?? 'auto'].shortLabel}
                </span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {CHAT_LANGUAGE_LIST.map((lang) => {
                  const selected = (profile.chatLanguage ?? 'auto') === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => onUpdatePersona({ chatLanguage: lang.id })}
                      className="min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor: selected
                          ? theme.badgeBg
                          : 'rgba(255, 255, 255, 0.04)',
                        color: selected ? theme.badgeText : '#9A94A6',
                        border: selected
                          ? `1px solid ${theme.badgeBorder}`
                          : '1px solid rgba(255, 255, 255, 0.07)',
                      }}
                    >
                      {lang.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Segmented Tab Switcher */}
            <div className="px-5 pt-4 shrink-0">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setActiveTab('memories')}
                  className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    activeTab === 'memories'
                      ? 'bg-white/[0.1] text-[#F5F3F7]'
                      : 'text-[#9A94A6] hover:text-[#F5F3F7]'
                  }`}
                >
                  Memories ({memories.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftUserName(profile.userName);
                    setDraftCompanionName(profile.companionName);
                    setActiveTab('persona');
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    activeTab === 'persona'
                      ? 'bg-white/[0.1] text-[#F5F3F7]'
                      : 'text-[#9A94A6] hover:text-[#F5F3F7]'
                  }`}
                >
                  Dynamic &amp; Profile
                </button>
              </div>
            </div>

            {drawerError && (
              <div className="mx-5 mt-3 rounded-xl bg-rose-500/10 border border-rose-400/20 px-3.5 py-2.5 text-xs text-rose-200">
                {drawerError}
              </div>
            )}

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto chat-scroll px-5 py-4 space-y-5">
              {activeTab === 'memories' ? (
                <>
                  <p className="text-xs leading-relaxed text-[#9A94A6]">
                    Details {profile.companionName} naturally picked up from your chats. Edit,
                    add, or remove anything anytime.
                  </p>

                  {/* Add memory manually */}
                  <form onSubmit={handleAddMemorySubmit} className="space-y-2">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newMemoryText}
                        maxLength={VALIDATION_LIMITS.MAX_MEMORY_LENGTH}
                        onChange={(e) => setNewMemoryText(e.target.value)}
                        placeholder="Add something she should remember..."
                        className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-white/[0.05] border border-white/[0.08] text-xs text-[#F5F3F7] placeholder:text-[#9A94A6]/60 focus:outline-none focus:border-white/25"
                      />
                      <button
                        type="submit"
                        disabled={addingMemory || !newMemoryText.trim()}
                        className="min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center text-[#F5F3F7] disabled:opacity-40 transition-opacity cursor-pointer"
                        style={{
                          background: theme.userBubbleGradient,
                          border: `1px solid ${theme.userBubbleBorder}`,
                        }}
                        aria-label="Add memory"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {MEMORY_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setNewMemoryCategory(cat)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] transition-colors cursor-pointer ${
                            newMemoryCategory === cat
                              ? 'bg-white/[0.12] text-[#F5F3F7]'
                              : 'bg-white/[0.03] text-[#9A94A6] hover:text-[#F5F3F7]'
                          }`}
                        >
                          {MEMORY_CATEGORY_LABELS[cat]}
                        </button>
                      ))}
                    </div>
                  </form>

                  {/* Memory list */}
                  {memories.length === 0 ? (
                    <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] p-5 text-center space-y-1.5">
                      <p className="text-sm font-medium text-[#F5F3F7]/90">
                        Nothing saved yet
                      </p>
                      <p className="text-xs text-[#9A94A6] leading-relaxed">
                        As you mention your hobbies, favorite music, goals, or how your week is
                        going, she&apos;ll naturally remember them here.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {memories.map((memory) => {
                        const isEditing = editingId === memory.id;
                        return (
                          <div
                            key={memory.id}
                            className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-3.5 space-y-2"
                          >
                            {isEditing ? (
                              <div className="space-y-2">
                                <textarea
                                  rows={2}
                                  value={editingText}
                                  maxLength={VALIDATION_LIMITS.MAX_MEMORY_LENGTH}
                                  onChange={(e) => setEditingText(e.target.value)}
                                  className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/15 text-xs text-[#F5F3F7] focus:outline-none focus:border-white/30 resize-none"
                                />
                                <div className="flex items-center justify-between gap-2">
                                  <select
                                    value={editingCategory}
                                    onChange={(e) =>
                                      setEditingCategory(e.target.value as MemoryCategory)
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-[#1C1924] border border-white/10 text-[11px] text-[#F5F3F7] focus:outline-none"
                                  >
                                    {MEMORY_CATEGORIES.map((cat) => (
                                      <option key={cat} value={cat}>
                                        {MEMORY_CATEGORY_LABELS[cat]}
                                      </option>
                                    ))}
                                  </select>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setEditingId(null)}
                                      className="px-2.5 py-1.5 rounded-lg text-[11px] text-[#9A94A6] hover:text-[#F5F3F7] cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSaveEdit(memory.id)}
                                      className="px-3 py-1.5 rounded-lg text-[11px] font-medium text-[#F5F3F7] cursor-pointer"
                                      style={{ backgroundColor: theme.accentHex }}
                                    >
                                      Save
                                    </button>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <>
                                <p className="text-[13px] leading-relaxed text-[#F5F3F7]/90">
                                  {memory.content}
                                </p>
                                <div className="flex items-center justify-between pt-0.5">
                                  <span className="text-[11px] text-[#9A94A6]">
                                    {MEMORY_CATEGORY_LABELS[memory.category]} ·{' '}
                                    {memory.source === 'auto' ? 'Picked up in chat' : 'Added by you'}
                                  </span>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => startEditing(memory)}
                                      className="p-2 rounded-lg text-[#9A94A6] hover:text-[#F5F3F7] hover:bg-white/[0.06] transition-colors cursor-pointer"
                                      aria-label="Edit memory"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteMemory(memory.id)}
                                      className="p-2 rounded-lg text-[#9A94A6] hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                      aria-label="Delete memory"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : (
                <>
                  {/* Companion voice & gender persona (Girl for boys / Boy for girls) */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-[#F5F3F7]/90">
                      Companion persona &amp; call voice
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'female', label: 'Girl (Female voice)' },
                          { id: 'male', label: 'Boy (Male voice)' },
                        ] as const
                      ).map((opt) => {
                        const selected = (profile.companionGender ?? 'female') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onUpdatePersona({ companionGender: opt.id })}
                            className="min-h-[42px] px-3 rounded-xl text-xs font-medium transition-colors cursor-pointer"
                            style={{
                              backgroundColor: selected
                                ? theme.badgeBg
                                : 'rgba(255, 255, 255, 0.04)',
                              color: selected ? theme.badgeText : '#9A94A6',
                              border: selected
                                ? `1px solid ${theme.badgeBorder}`
                                : '1px solid rgba(255, 255, 255, 0.07)',
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Relationship Mode switcher */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-[#F5F3F7]/90">
                      Relationship dynamic
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      {RELATIONSHIP_MODE_LIST.map((mode) => {
                        const selected = profile.relationshipMode === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => onUpdatePersona({ relationshipMode: mode.id })}
                            className="text-left rounded-xl p-3 transition-all duration-200 cursor-pointer"
                            style={{
                              backgroundColor: selected
                                ? mode.badgeBg
                                : 'rgba(255, 255, 255, 0.04)',
                              border: selected
                                ? `1px solid ${mode.badgeBorder}`
                                : '1px solid rgba(255, 255, 255, 0.07)',
                            }}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-semibold text-[#F5F3F7]">
                                {mode.shortLabel}
                              </span>
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: mode.accentHex }}
                              />
                            </div>
                            <p className="text-[11px] text-[#9A94A6] mt-1 line-clamp-2">
                              {mode.tagline}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Personality flavor */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-[#F5F3F7]/90">
                      Personality flavor
                    </h3>
                    <div className="space-y-1.5">
                      {PERSONALITY_FLAVOR_LIST.map((flavor) => {
                        const selected = profile.personalityFlavor === flavor.id;
                        return (
                          <button
                            key={flavor.id}
                            type="button"
                            onClick={() => onUpdatePersona({ personalityFlavor: flavor.id })}
                            className="w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer"
                            style={{
                              backgroundColor: selected
                                ? 'rgba(255, 255, 255, 0.09)'
                                : 'rgba(255, 255, 255, 0.035)',
                              border: selected
                                ? `1px solid ${theme.badgeBorder}`
                                : '1px solid rgba(255, 255, 255, 0.06)',
                            }}
                          >
                            <div>
                              <p className="text-xs font-medium text-[#F5F3F7]">{flavor.label}</p>
                              <p className="text-[11px] text-[#9A94A6]">{flavor.description}</p>
                            </div>
                            {selected && (
                              <Check
                                className="w-4 h-4 shrink-0"
                                style={{ color: theme.secondaryHex }}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Portrait switcher */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-[#F5F3F7]/90">Her portrait</h3>
                    <div className="grid grid-cols-5 gap-2">
                      {AVATAR_OPTIONS.map((option) => {
                        const selected = profile.avatarId === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => onUpdatePersona({ avatarId: option.id })}
                            className="flex flex-col items-center gap-1 cursor-pointer"
                            aria-label={`Switch portrait to ${option.label}`}
                          >
                            <div
                              className={`rounded-full p-0.5 transition-all ${
                                selected ? 'scale-105' : 'opacity-65 hover:opacity-100'
                              }`}
                              style={{
                                boxShadow: selected
                                  ? `0 0 0 2px ${theme.secondaryHex}`
                                  : '0 0 0 1px rgba(255,255,255,0.1)',
                              }}
                            >
                              <CompanionAvatar
                                avatarId={option.id}
                                name={profile.companionName}
                                size="md"
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Names */}
                  <form onSubmit={handleSaveNames} className="space-y-2.5 pt-1">
                    <h3 className="text-xs font-semibold text-[#F5F3F7]/90">Names</h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] text-[#9A94A6]">Your name</label>
                        <input
                          type="text"
                          value={draftUserName}
                          maxLength={VALIDATION_LIMITS.MAX_NAME_LENGTH}
                          onChange={(e) => setDraftUserName(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.08] text-xs text-[#F5F3F7] focus:outline-none focus:border-white/25"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] text-[#9A94A6]">Her name</label>
                        <input
                          type="text"
                          value={draftCompanionName}
                          maxLength={VALIDATION_LIMITS.MAX_NAME_LENGTH}
                          onChange={(e) => setDraftCompanionName(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.05] border border-white/[0.08] text-xs text-[#F5F3F7] focus:outline-none focus:border-white/25"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={
                        savingNames ||
                        (draftUserName.trim() === profile.userName &&
                          draftCompanionName.trim() === profile.companionName)
                      }
                      className="min-h-[38px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] disabled:opacity-40 text-xs font-medium text-[#F5F3F7] transition-colors cursor-pointer"
                    >
                      {savingNames ? 'Saving...' : namesSavedHint ? 'Saved' : 'Save names'}
                    </button>
                  </form>
                </>
              )}
            </div>

            {/* Footer actions */}
            <div className="px-5 py-4 border-t border-white/[0.07] space-y-2.5 shrink-0">
              {confirmResetOpen ? (
                <div className="rounded-2xl bg-white/[0.04] border border-white/[0.09] p-3.5 space-y-3">
                  <p className="text-xs font-medium text-[#F5F3F7]">
                    Start a fresh conversation?
                  </p>
                  <label className="flex items-center gap-2 text-xs text-[#9A94A6] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alsoClearMemories}
                      onChange={(e) => setAlsoClearMemories(e.target.checked)}
                      className="rounded accent-rose-400"
                    />
                    <span>Also clear saved memories</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={() => setConfirmResetOpen(false)}
                      className="flex-1 min-h-[38px] rounded-xl bg-white/[0.05] text-xs text-[#9A94A6] hover:text-[#F5F3F7] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={handleConfirmReset}
                      className="flex-1 min-h-[38px] rounded-xl bg-rose-500/20 border border-rose-400/30 text-xs font-medium text-rose-200 hover:bg-rose-500/30 transition-colors cursor-pointer"
                    >
                      {resetting ? 'Resetting...' : 'Start fresh'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(true)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Start fresh</span>
                  </button>

                  {isOfflineGuest && onUpgradeGuestToCloud ? (
                    <button
                      type="button"
                      disabled={!isOnline || upgradingCloud}
                      onClick={async () => {
                        setDrawerError(null);
                        setUpgradingCloud(true);
                        try {
                          await onUpgradeGuestToCloud();
                        } catch (err) {
                          setDrawerError(
                            err instanceof Error ? err.message : 'Could not sign in right now.',
                          );
                        } finally {
                          setUpgradingCloud(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-medium text-[#F5F3F7] disabled:opacity-40 transition-colors cursor-pointer"
                      style={{
                        backgroundColor: theme.badgeBg,
                        border: `1px solid ${theme.badgeBorder}`,
                      }}
                    >
                      <CloudUpload className="w-3.5 h-3.5" />
                      <span>{upgradingCloud ? 'Syncing...' : 'Cloud sync'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign out</span>
                    </button>
                  )}
                </div>
              )}

              {isOfflineGuest ? (
                <p className="text-[11px] text-[#9A94A6]/75 text-center">
                  {isOnline
                    ? 'Saved on this device · Tap Cloud sync to back up across devices'
                    : 'Saved privately on this device (offline mode)'}
                </p>
              ) : (
                userEmail && (
                  <p className="text-[11px] text-[#9A94A6]/70 truncate text-center">
                    {isOnline
                      ? `Synced privately as ${userEmail}`
                      : `Offline · Cached locally, auto-syncs as ${userEmail}`}
                  </p>
                )
              )}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
