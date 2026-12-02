import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCheck,
  Clock,
  Copy,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  MessageSquarePlus,
  Phone,
  Search,
  Share2,
  Trash2,
  Unlock,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  QUICK_REACTIONS,
  RELATIONSHIP_MODES,
  VALIDATION_LIMITS,
  type CallType,
  type DirectCall,
  type DirectMessage,
  type DirectRoom,
  type RelationshipMode,
  type UserProfile,
} from '../types';
import {
  createDirectRoom,
  deleteDirectMessage,
  joinDirectRoomByCode,
  leaveOrDeleteDirectRoom,
  markDirectMessageRead,
  normalizeInviteCode,
  reactToDirectMessage,
  sendDirectMessage,
  setDirectRoomTyping,
  subscribeDirectMessages,
  toggleDirectRoomJoinable,
} from '../lib/directChat';
import { subscribeActiveDirectCall } from '../lib/directCall';
import { DirectCallOverlay } from './DirectCallOverlay';
import { ConnectivityBanner } from './ConnectivityBanner';

interface PeopleMessengerProps {
  uid: string;
  profile: UserProfile;
  rooms: DirectRoom[];
  initialRoomId: string | null;
  onClearInitialRoomId: () => void;
  onBackToCompanion: () => void;
  isOnline?: boolean;
  justReconnected?: boolean;
}

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #4F6D9A, #283652)',
  'linear-gradient(135deg, #D98A5F, #7B442B)',
  'linear-gradient(135deg, #C06C84, #633043)',
  'linear-gradient(135deg, #6E7F91, #2D3542)',
  'linear-gradient(135deg, #8B6FA8, #3D2E52)',
];

function hashColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

function getRoomDisplayName(room: DirectRoom, currentUid: string): string {
  const otherNames = Object.entries(room.participantNames)
    .filter(([id]) => id !== currentUid)
    .map(([, name]) => name)
    .filter(Boolean);

  if (room.participantIds.length === 2 && otherNames.length === 1) {
    return otherNames[0];
  }
  return room.roomName;
}

function formatCompactTime(ms: number): string {
  if (!ms) return '';
  try {
    const now = new Date();
    const dt = new Date(ms);
    const sameDay =
      now.getFullYear() === dt.getFullYear() &&
      now.getMonth() === dt.getMonth() &&
      now.getDate() === dt.getDate();

    if (sameDay) {
      return new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      }).format(dt);
    }
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
    }).format(dt);
  } catch {
    return '';
  }
}

export function PeopleMessenger({
  uid,
  profile,
  rooms,
  initialRoomId,
  onClearInitialRoomId,
  onBackToCompanion,
  isOnline = true,
  justReconnected = false,
}: PeopleMessengerProps) {
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(initialRoomId);
  const [searchQuery, setSearchQuery] = useState('');
  const [panelMode, setPanelMode] = useState<'none' | 'create' | 'join'>('none');
  const [newRoomName, setNewRoomName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [activeMessageMenuId, setActiveMessageMenuId] = useState<string | null>(null);
  const [showInviteCard, setShowInviteCard] = useState(false);
  const [copiedState, setCopiedState] = useState<'code' | 'link' | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());
  const [activeDirectCall, setActiveDirectCall] = useState<DirectCall | null>(null);
  const [outgoingCallReq, setOutgoingCallReq] = useState<{
    callType: CallType;
    nonce: number;
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingPingRef = useRef<number>(0);

  const theme = RELATIONSHIP_MODES[profile.relationshipMode as RelationshipMode];
  const activeRoom = useMemo(
    () => rooms.find((r) => r.roomId === selectedRoomId) ?? null,
    [rooms, selectedRoomId],
  );

  // Sync incoming deep-link room selection
  useEffect(() => {
    if (initialRoomId) {
      setSelectedRoomId(initialRoomId);
      onClearInitialRoomId();
    }
  }, [initialRoomId, onClearInitialRoomId]);

  // Periodically refresh timestamp so typing indicators expire cleanly after 5s
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 2000);
    return () => clearInterval(id);
  }, []);

  // Subscribe to messages and live calls for the currently open room
  useEffect(() => {
    if (!selectedRoomId) {
      setMessages([]);
      setActiveDirectCall(null);
      setOutgoingCallReq(null);
      return;
    }
    const unsubMessages = subscribeDirectMessages(
      selectedRoomId,
      (list) => setMessages(list),
      (err) => setActionError(err.message),
    );
    const unsubCalls = subscribeActiveDirectCall(
      selectedRoomId,
      (call) => setActiveDirectCall(call),
      (err) => setActionError(err.message),
    );
    return () => {
      unsubMessages();
      unsubCalls();
    };
  }, [selectedRoomId]);

  // Auto-mark incoming messages as read when viewing the room
  useEffect(() => {
    if (!selectedRoomId || messages.length === 0) return;
    const unreadIncoming = messages.filter(
      (m) => m.senderId !== uid && !m.readBy.includes(uid),
    );
    for (const msg of unreadIncoming) {
      void markDirectMessageRead({
        roomId: selectedRoomId,
        messageId: msg.id,
        existingReadBy: msg.readBy,
        uid,
      });
    }
  }, [selectedRoomId, messages, uid]);

  // Auto-scroll room stream
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages.length, activeRoom?.typingUserId]);

  // Auto-resize composer
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = '0px';
    ta.style.height = `${Math.max(Math.min(ta.scrollHeight, 108), 24)}px`;
  }, [draft]);

  // Clean up typing indicator when leaving a room
  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, [selectedRoomId]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rooms;
    return rooms.filter((r) => {
      const display = getRoomDisplayName(r, uid).toLowerCase();
      return (
        display.includes(q) ||
        r.roomName.toLowerCase().includes(q) ||
        r.roomId.toLowerCase().includes(q) ||
        r.lastMessageText.toLowerCase().includes(q)
      );
    });
  }, [rooms, searchQuery, uid]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setActionLoading(true);
    try {
      const createdId = await createDirectRoom({
        uid,
        userName: profile.userName,
        roomName: newRoomName.trim() || `${profile.userName}'s Chat`,
      });
      setNewRoomName('');
      setPanelMode('none');
      setSelectedRoomId(createdId);
      setShowInviteCard(true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not create chat room.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeInviteCode(joinCode);
    if (normalized.length < 6) {
      setActionError('Enter the 8-character invite code your friend shared.');
      return;
    }
    setActionError(null);
    setActionLoading(true);
    try {
      const joinedId = await joinDirectRoomByCode({
        rawCode: normalized,
        uid,
        userName: profile.userName,
      });
      setJoinCode('');
      setPanelMode('none');
      setSelectedRoomId(joinedId);
      setShowInviteCard(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not join chat room.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (!selectedRoomId) return;

    const now = Date.now();
    if (value.trim().length > 0 && now - lastTypingPingRef.current > 2200) {
      lastTypingPingRef.current = now;
      void setDirectRoomTyping({ roomId: selectedRoomId, uid, isTyping: true });
    }

    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    if (value.trim().length === 0) {
      void setDirectRoomTyping({ roomId: selectedRoomId, uid, isTyping: false });
    } else {
      typingTimerRef.current = setTimeout(() => {
        void setDirectRoomTyping({ roomId: selectedRoomId, uid, isTyping: false });
      }, 3800);
    }
  };

  const handleSendDirect = async () => {
    if (!selectedRoomId || !draft.trim()) return;
    const text = draft.trim();
    setDraft('');
    setActionError(null);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    try {
      await sendDirectMessage({
        roomId: selectedRoomId,
        uid,
        senderName: profile.userName,
        text,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not send message.');
    }
  };

  const handleCopyInvite = async (kind: 'code' | 'link') => {
    if (!activeRoom) return;
    const url = `${window.location.origin}${window.location.pathname}?join=${activeRoom.roomId}`;
    const value = kind === 'code' ? activeRoom.roomId : url;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedState(kind);
      setTimeout(() => setCopiedState(null), 1800);
    } catch {
      setActionError('Unable to copy automatically — select the invite code manually.');
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom) return;
    setActionError(null);
    try {
      await leaveOrDeleteDirectRoom(activeRoom, uid);
      setConfirmLeave(false);
      setSelectedRoomId(null);
      setShowInviteCard(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not leave chat.');
    }
  };

  // --- ROOM CONVERSATION VIEW ---
  if (activeRoom) {
    const displayName = getRoomDisplayName(activeRoom, uid);
    const otherTyping =
      activeRoom.typingUserId &&
      activeRoom.typingUserId !== uid &&
      nowTick - activeRoom.typingUpdatedAtMs < 5500;
    const otherTypingName = otherTyping
      ? activeRoom.participantNames[activeRoom.typingUserId] || 'Friend'
      : '';
    const waitingForFriend = activeRoom.participantIds.length < 2;

    return (
      <div className="relative z-10 flex flex-col h-full w-full">
        {/* Room Header */}
        <header className="h-[64px] shrink-0 px-3.5 flex items-center justify-between gap-2.5 border-b border-white/[0.06] bg-[#0E0C12]/60 backdrop-blur-xl relative z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedRoomId(null);
                setShowInviteCard(false);
                setConfirmLeave(false);
                setActiveMessageMenuId(null);
              }}
              className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.04] hover:bg-white/[0.09] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer shrink-0"
              aria-label="Back to chats list"
            >
              <ArrowLeft className="w-[18px] h-[18px]" />
            </button>

            <div
              className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold text-[#F5F3F7] shrink-0"
              style={{
                background: hashColor(activeRoom.roomId),
                boxShadow: `0 0 0 1.5px ${theme.ringColor}`,
              }}
            >
              {(displayName[0] || 'C').toUpperCase()}
            </div>

            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-[#F5F3F7] truncate">
                {displayName}
              </h2>
              <p className="text-xs truncate" style={{ color: otherTyping ? theme.secondaryHex : '#9A94A6' }}>
                {otherTyping
                  ? `${otherTypingName} is typing...`
                  : waitingForFriend
                    ? 'Waiting for friend to join'
                    : `${activeRoom.participantIds.length} connected · Live`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!isOnline) {
                  setActionError(
                    'Live voice calls require internet. You can still send text messages—they will deliver automatically when you reconnect.',
                  );
                  return;
                }
                setActionError(null);
                setOutgoingCallReq({ callType: 'audio', nonce: Date.now() });
              }}
              className={`min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer ${
                !isOnline ? 'opacity-45' : ''
              }`}
              aria-label={`Voice call ${displayName}`}
              title={isOnline ? 'Voice call' : 'Voice call (Needs internet)'}
            >
              <Phone className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isOnline) {
                  setActionError(
                    'Live video calls require internet. You can still send text messages—they will deliver automatically when you reconnect.',
                  );
                  return;
                }
                setActionError(null);
                setOutgoingCallReq({ callType: 'video', nonce: Date.now() });
              }}
              className={`min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer ${
                !isOnline ? 'opacity-45' : ''
              }`}
              aria-label={`Video call ${displayName}`}
              title={isOnline ? 'Video call' : 'Video call (Needs internet)'}
            >
              <Video className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setShowInviteCard((prev) => !prev);
                setConfirmLeave(false);
              }}
              className="min-w-[38px] min-h-[38px] rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer"
              aria-label="Share invite code and room options"
              title="Invite & room controls"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </header>

        <ConnectivityBanner
          isOnline={isOnline}
          justReconnected={justReconnected}
          offlineText="Offline · Cached thread — new messages queue until online"
          reconnectedText="Back online · Messages synced"
        />

        {/* Real-time Two-Way Peer Audio/Video Call Overlay & Incoming Banner */}
        <DirectCallOverlay
          uid={uid}
          userName={profile.userName}
          room={activeRoom}
          relationshipMode={profile.relationshipMode}
          incomingOrActiveCall={activeDirectCall}
          outgoingRequest={outgoingCallReq}
          onClearOutgoingRequest={() => setOutgoingCallReq(null)}
        />

        {/* Shareable Invite & Room Settings Panel */}
        <AnimatePresence>
          {(showInviteCard || waitingForFriend) && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="mx-3.5 mt-3 rounded-2xl glass-surface p-3.5 space-y-3 shrink-0"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#F5F3F7]">
                    {waitingForFriend ? 'Invite your friend to chat live' : 'Room invite & privacy'}
                  </p>
                  <p className="text-[11px] text-[#9A94A6] mt-0.5">
                    Share this private code or link for instant two-way messaging.
                  </p>
                </div>
                {!waitingForFriend && (
                  <button
                    type="button"
                    onClick={() => setShowInviteCard(false)}
                    className="p-1.5 text-[#9A94A6] hover:text-[#F5F3F7] cursor-pointer"
                    aria-label="Hide invite details"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/[0.08]">
                <span className="font-mono text-sm font-semibold tracking-[0.16em] text-[#F5F3F7] tabular-nums">
                  {activeRoom.roomId}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite('code')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-[11px] font-medium text-[#F5F3F7] transition-colors cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedState === 'code' ? 'Copied' : 'Code'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite('link')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[#F5F3F7] transition-colors cursor-pointer"
                    style={{
                      backgroundColor: theme.badgeBg,
                      border: `1px solid ${theme.badgeBorder}`,
                    }}
                  >
                    <Link2 className="w-3 h-3" />
                    <span>{copiedState === 'link' ? 'Copied' : 'Link'}</span>
                  </button>
                </div>
              </div>

              {/* Participants + Lock/Leave controls */}
              <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
                <span className="text-[11px] text-[#9A94A6] truncate">
                  In chat: {Object.values(activeRoom.participantNames).join(', ')}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void toggleDirectRoomJoinable(activeRoom.roomId, !activeRoom.isJoinable)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer"
                  >
                    {activeRoom.isJoinable ? (
                      <>
                        <Unlock className="w-3 h-3" />
                        <span>Open</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-3 h-3" />
                        <span>Locked</span>
                      </>
                    )}
                  </button>

                  {!confirmLeave ? (
                    <button
                      type="button"
                      onClick={() => setConfirmLeave(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-rose-500/15 text-[11px] text-[#9A94A6] hover:text-rose-200 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3 h-3" />
                      <span>Leave</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleLeaveRoom()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-400/30 text-[11px] font-medium text-rose-200 cursor-pointer"
                    >
                      Confirm leave
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Live Message Stream */}
        <div
          ref={scrollRef}
          onClick={() => setActiveMessageMenuId(null)}
          className="flex-1 overflow-y-auto chat-scroll px-4 pt-4 pb-3 space-y-2"
        >
          {messages.length === 0 ? (
            <div className="py-12 text-center space-y-1.5">
              <p className="text-sm font-medium text-[#F5F3F7]/90">
                Say hi to start the thread
              </p>
              <p className="text-xs text-[#9A94A6] max-w-[260px] mx-auto leading-relaxed">
                Messages sync live in real time across devices as soon as both of you are connected.
              </p>
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {messages.map((msg, idx) => {
                const isMine = msg.senderId === uid;
                const prev = idx > 0 ? messages[idx - 1] : null;
                const next = idx < messages.length - 1 ? messages[idx + 1] : null;
                const samePrev = prev?.senderId === msg.senderId;
                const isLastInGroup = next?.senderId !== msg.senderId;
                const seenByOther = msg.readBy.some((id) => id !== uid);
                const menuOpen = activeMessageMenuId === msg.id;

                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} ${
                      samePrev ? 'mt-0.5' : 'mt-2.5'
                    }`}
                  >
                    {!isMine && !samePrev && (
                      <span className="text-[11px] text-[#9A94A6] mb-1 ml-1">
                        {msg.senderName}
                      </span>
                    )}

                    <div className="relative max-w-[80%]">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveMessageMenuId(menuOpen ? null : msg.id);
                        }}
                        className={`text-left px-4 py-2.5 text-[15px] leading-[1.48] text-[#F5F3F7] break-words transition-all cursor-pointer ${
                          isMine
                            ? isLastInGroup
                              ? 'rounded-[20px] rounded-br-[6px]'
                              : 'rounded-[20px]'
                            : isLastInGroup
                              ? 'rounded-[20px] rounded-bl-[6px]'
                              : 'rounded-[20px]'
                        }`}
                        style={
                          isMine
                            ? {
                                background: theme.userBubbleGradient,
                                border: `1px solid ${theme.userBubbleBorder}`,
                              }
                            : {
                                backgroundColor: '#1C1924',
                                border: '1px solid rgba(255, 255, 255, 0.06)',
                              }
                        }
                      >
                        {msg.text}
                      </button>

                      {/* Reaction badge */}
                      {msg.reaction && (
                        <span
                          className={`absolute -bottom-2.5 ${
                            isMine ? 'left-2' : 'right-2'
                          } px-1.5 py-0.5 rounded-full bg-[#1C1924] border border-white/15 text-xs leading-none shadow`}
                        >
                          {msg.reaction}
                        </span>
                      )}

                      {/* Quick reaction & unsend bar */}
                      <AnimatePresence>
                        {menuOpen && (
                          <motion.div
                            initial={{ opacity: 0, scale: 0.94, y: 4 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.94, y: 4 }}
                            transition={{ duration: 0.14 }}
                            onClick={(e) => e.stopPropagation()}
                            className={`absolute z-30 -top-11 ${
                              isMine ? 'right-0' : 'left-0'
                            } glass-surface-strong rounded-full px-2 py-1 flex items-center gap-1 shadow-xl`}
                          >
                            {QUICK_REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => {
                                  const nextEmoji = msg.reaction === emoji ? '' : emoji;
                                  setActiveMessageMenuId(null);
                                  void reactToDirectMessage({
                                    roomId: activeRoom.roomId,
                                    messageId: msg.id,
                                    reaction: nextEmoji,
                                  });
                                }}
                                className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-sm transition-transform active:scale-90 cursor-pointer"
                                aria-label={`React with ${emoji}`}
                              >
                                {emoji}
                              </button>
                            ))}
                            {isMine && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMessageMenuId(null);
                                  void deleteDirectMessage(activeRoom.roomId, msg.id);
                                }}
                                className="w-7 h-7 rounded-full hover:bg-rose-500/20 flex items-center justify-center text-rose-300 transition-colors cursor-pointer ml-0.5"
                                aria-label="Unsend message"
                                title="Unsend"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {isLastInGroup && (
                      <div
                        className={`flex items-center gap-1 ${
                          msg.reaction ? 'mt-3' : 'mt-1'
                        } px-1 text-[10px] text-[#9A94A6]/80`}
                      >
                        <span className="tabular-nums">{formatCompactTime(msg.createdAtMs)}</span>
                        {isMine &&
                          (!isOnline && msg.pendingSync ? (
                            <Clock
                              className="w-3 h-3 text-amber-300/80"
                              aria-label="Queued to send when online"
                            />
                          ) : seenByOther ? (
                            <CheckCheck
                              className="w-3 h-3"
                              style={{ color: theme.secondaryHex }}
                              aria-label="Seen"
                            />
                          ) : (
                            <Check className="w-3 h-3 text-[#9A94A6]/70" aria-label="Delivered" />
                          ))}
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          )}

          {/* Live Remote Typing Bubble */}
          <AnimatePresence>
            {otherTyping && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 4 }}
                className="flex items-center gap-2 pt-2"
              >
                <div className="px-4 py-3 rounded-[20px] rounded-bl-[6px] bg-[#1C1924] border border-white/[0.06] flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#9A94A6] animate-typing-dot" />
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

          {actionError && (
            <div className="pt-2">
              <p className="rounded-xl bg-rose-500/10 border border-rose-400/20 px-3.5 py-2 text-xs text-rose-200">
                {actionError}
              </p>
            </div>
          )}
        </div>

        {/* Floating Composer */}
        <div className="px-3.5 pb-4 pt-2 shrink-0">
          <div className="glass-surface rounded-[26px] pl-4 pr-2 py-1.5 flex items-end gap-2 shadow-lg">
            <textarea
              ref={textareaRef}
              rows={1}
              value={draft}
              maxLength={VALIDATION_LIMITS.MAX_MESSAGE_LENGTH}
              onChange={(e) => handleDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendDirect();
                }
              }}
              placeholder={`Message ${displayName}...`}
              className="flex-1 bg-transparent py-2.5 text-[15px] leading-snug text-[#F5F3F7] placeholder:text-[#9A94A6]/65 focus:outline-none resize-none max-h-[108px]"
            />

            <button
              type="button"
              disabled={!draft.trim()}
              onClick={() => void handleSendDirect()}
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

  // --- INBOX VIEW (WhatsApp / Messenger style chat list) ---
  return (
    <div className="relative z-10 flex flex-col h-full w-full">
      {/* Top Header */}
      <header className="h-[64px] shrink-0 px-4 flex items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0E0C12]/60 backdrop-blur-xl">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToCompanion}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer shrink-0"
            aria-label={`Back to ${profile.companionName}`}
          >
            <ArrowLeft className="w-[18px] h-[18px]" />
          </button>
          <div className="min-w-0">
            <h1 className="text-[15px] font-semibold text-[#F5F3F7] truncate">
              Direct Messages
            </h1>
            <p className="text-xs text-[#9A94A6] truncate">
              Real-time chat with people
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setActionError(null);
            setPanelMode((prev) => (prev === 'create' ? 'none' : 'create'));
          }}
          className="min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center text-[#F5F3F7] transition-colors cursor-pointer shrink-0"
          style={{
            background: theme.userBubbleGradient,
            border: `1px solid ${theme.userBubbleBorder}`,
          }}
          aria-label="Start a new chat"
          title="New chat"
        >
          <MessageSquarePlus className="w-[18px] h-[18px]" />
        </button>
      </header>

      <ConnectivityBanner
        isOnline={isOnline}
        justReconnected={justReconnected}
        offlineText="Offline · Viewing cached chats — new texts queue until online"
        reconnectedText="Back online · Chats synced"
      />

      {/* Quick Actions Row: New Chat & Join Code */}
      <div className="px-4 pt-3.5 pb-2 space-y-2.5 shrink-0">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              setPanelMode((prev) => (prev === 'create' ? 'none' : 'create'));
            }}
            className="min-h-[44px] px-3.5 rounded-2xl text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
            style={{
              backgroundColor:
                panelMode === 'create' ? theme.badgeBg : 'rgba(255, 255, 255, 0.045)',
              color: panelMode === 'create' ? theme.badgeText : '#F5F3F7',
              border:
                panelMode === 'create'
                  ? `1px solid ${theme.badgeBorder}`
                  : '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <MessageSquarePlus className="w-4 h-4 shrink-0" />
            <span>New chat</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActionError(null);
              setPanelMode((prev) => (prev === 'join' ? 'none' : 'join'));
            }}
            className="min-h-[44px] px-3.5 rounded-2xl text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
            style={{
              backgroundColor:
                panelMode === 'join' ? theme.badgeBg : 'rgba(255, 255, 255, 0.045)',
              color: panelMode === 'join' ? theme.badgeText : '#F5F3F7',
              border:
                panelMode === 'join'
                  ? `1px solid ${theme.badgeBorder}`
                  : '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <KeyRound className="w-4 h-4 shrink-0" />
            <span>Join with code</span>
          </button>
        </div>

        {/* Inline Create / Join Forms */}
        <AnimatePresence mode="wait">
          {panelMode === 'create' && (
            <motion.form
              key="create-form"
              onSubmit={handleCreateRoom}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="rounded-2xl glass-surface p-3.5 space-y-2.5"
            >
              <label className="block text-xs font-medium text-[#F5F3F7]">
                Name this chat
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newRoomName}
                  maxLength={60}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="e.g. Karthik, College Buddies..."
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-black/30 border border-white/[0.09] text-xs text-[#F5F3F7] placeholder:text-[#9A94A6]/60 focus:outline-none focus:border-white/25"
                />
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="min-h-[42px] px-4 rounded-xl text-xs font-medium text-[#F5F3F7] disabled:opacity-50 cursor-pointer shrink-0"
                  style={{
                    background: theme.userBubbleGradient,
                    border: `1px solid ${theme.userBubbleBorder}`,
                  }}
                >
                  {actionLoading ? '...' : 'Create'}
                </button>
              </div>
              <p className="text-[11px] text-[#9A94A6]">
                Creates a private room with a shareable invite code and link.
              </p>
            </motion.form>
          )}

          {panelMode === 'join' && (
            <motion.form
              key="join-form"
              onSubmit={handleJoinRoom}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="rounded-2xl glass-surface p-3.5 space-y-2.5"
            >
              <label className="block text-xs font-medium text-[#F5F3F7]">
                Enter friend&apos;s invite code
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={joinCode}
                  maxLength={24}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="e.g. K7P9X2M4"
                  className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-black/30 border border-white/[0.09] font-mono tracking-wider text-xs text-[#F5F3F7] placeholder:text-[#9A94A6]/60 focus:outline-none focus:border-white/25 uppercase"
                />
                <button
                  type="submit"
                  disabled={actionLoading || !joinCode.trim()}
                  className="min-h-[42px] px-4 rounded-xl text-xs font-medium text-[#F5F3F7] disabled:opacity-50 cursor-pointer shrink-0"
                  style={{
                    background: theme.userBubbleGradient,
                    border: `1px solid ${theme.userBubbleBorder}`,
                  }}
                >
                  {actionLoading ? '...' : 'Join'}
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        {actionError && (
          <p className="rounded-xl bg-rose-500/10 border border-rose-400/20 px-3.5 py-2 text-xs text-rose-200">
            {actionError}
          </p>
        )}

        {/* Search bar */}
        {rooms.length > 0 && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#9A94A6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats..."
              className="w-full min-h-[40px] pl-9 pr-3.5 rounded-xl bg-white/[0.04] border border-white/[0.07] text-xs text-[#F5F3F7] placeholder:text-[#9A94A6]/65 focus:outline-none focus:border-white/20"
            />
          </div>
        )}
      </div>

      {/* Chat List */}
      <div className="flex-1 overflow-y-auto chat-scroll px-4 pb-6 pt-1 space-y-1.5">
        {filteredRooms.length === 0 ? (
          <div className="my-10 rounded-3xl glass-surface p-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-white/[0.06] flex items-center justify-center mx-auto">
              <Users className="w-5 h-5" style={{ color: theme.secondaryHex }} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#F5F3F7]">
                {rooms.length === 0 ? 'No direct chats yet' : 'No matching chats'}
              </p>
              <p className="text-xs leading-relaxed text-[#9A94A6]">
                {rooms.length === 0
                  ? 'Start a new private chat and share the invite link or code with a friend to message live both ways—just like WhatsApp or Messenger.'
                  : 'Try a different name or invite code.'}
              </p>
            </div>
          </div>
        ) : (
          filteredRooms.map((room) => {
            const displayName = getRoomDisplayName(room, uid);
            const isTypingHere =
              room.typingUserId &&
              room.typingUserId !== uid &&
              nowTick - room.typingUpdatedAtMs < 5500;
            const hasIncomingLast =
              Boolean(room.lastMessageSenderId) && room.lastMessageSenderId !== uid;

            return (
              <button
                key={room.roomId}
                type="button"
                onClick={() => {
                  setActionError(null);
                  setSelectedRoomId(room.roomId);
                }}
                className="w-full min-h-[68px] px-3.5 py-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.065] border border-white/[0.06] flex items-center gap-3 text-left transition-colors cursor-pointer"
              >
                <div
                  className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-semibold text-[#F5F3F7] shrink-0"
                  style={{ background: hashColor(room.roomId) }}
                >
                  {(displayName[0] || 'C').toUpperCase()}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#F5F3F7] truncate">
                      {displayName}
                    </span>
                    <span className="text-[11px] text-[#9A94A6] shrink-0 tabular-nums">
                      {formatCompactTime(room.lastMessageAtMs || room.updatedAtMs)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <p
                      className="text-xs truncate"
                      style={{ color: isTypingHere ? theme.secondaryHex : '#9A94A6' }}
                    >
                      {isTypingHere
                        ? 'typing...'
                        : room.lastMessageText
                          ? `${room.lastMessageSenderId === uid ? 'You: ' : ''}${room.lastMessageText}`
                          : `Invite code: ${room.roomId}`}
                    </p>

                    {hasIncomingLast && (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: theme.accentHex }}
                        aria-label="Recent message"
                      />
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
