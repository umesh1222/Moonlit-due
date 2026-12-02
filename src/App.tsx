import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Moon } from 'lucide-react';
import {
  addUserMemory,
  auth,
  clearAllMemories,
  clearAllMessages,
  createUserProfile,
  deleteUserMemory,
  googleProvider,
  markMessageAsRead,
  saveChatMessage,
  setConversationTurns,
  subscribeMemories,
  subscribeMessages,
  subscribeUserProfile,
  updateUserMemory,
  updateUserPersona,
} from './lib/firebase';
import {
  fetchCompanionReply,
  fetchConversationInsights,
  fetchOpeningMessages,
} from './lib/api';
import { getClientTimeContext } from './lib/timeContext';
import {
  generateOfflineInsights,
  generateOfflineOpening,
  generateOfflineReply,
} from './lib/offlineCompanion';
import {
  addOfflineGuestMemory,
  appendOfflineGuestMessage,
  clearOfflineGuestStore,
  createOfflineGuestProfile,
  editOfflineGuestMemory,
  loadOfflineGuestStore,
  markOfflineGuestMessageRead,
  removeOfflineGuestMemory,
  saveOfflineGuestStore,
  updateOfflineGuestProfile,
  type OfflineGuestStore,
} from './lib/offlineStorage';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  ADMIN_EMAIL,
  RELATIONSHIP_MODES,
  type AvatarId,
  type CallType,
  type ChatLanguage,
  type ChatMessage,
  type CompanionGender,
  type ConversationInsights,
  type DirectRoom,
  type MemoryCategory,
  type PersonalityFlavor,
  type RelationshipMode,
  type UserMemory,
  type UserProfile,
} from './types';
import { joinDirectRoomByCode, normalizeInviteCode, subscribeDirectRooms } from './lib/directChat';
import { AmbientGlow } from './components/AmbientGlow';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OnboardingFlow } from './components/OnboardingFlow';
import { ChatView } from './components/ChatView';
import { MemoriesSettingsDrawer } from './components/MemoriesSettingsDrawer';
import { InsightsModal } from './components/InsightsModal';
import { PeopleMessenger } from './components/PeopleMessenger';
import { AiCallModal } from './components/AiCallModal';
import { AdminDashboard } from './components/AdminDashboard';

function computeTypingDelayMs(text: string, isFirstBubble: boolean): number {
  const length = text.trim().length;
  // Crisp, natural texting cadence for short human messages
  if (length <= 28) {
    const base = isFirstBubble ? 650 : 600;
    return base + Math.floor(Math.random() * 280);
  }
  const base = isFirstBubble ? 900 : 850;
  const scaled = Math.min(1850, base + length * 9);
  const jitter = Math.floor(Math.random() * 220);
  return Math.min(2000, Math.max(750, scaled + jitter));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('offline')
  );
}

function MoonlitApp() {
  const { isOnline, justReconnected } = useOnlineStatus();

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Cloud Firestore state (signed-in users, automatically cached offline via persistentLocalCache)
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoaded, setMessagesLoaded] = useState(false);
  const [memories, setMemories] = useState<UserMemory[]>([]);

  // Offline Local Guest state (for users who start offline without signing in first)
  const [guestStore, setGuestStore] = useState<OfflineGuestStore>(() => loadOfflineGuestStore());
  const [offlineGuestActive, setOfflineGuestActive] = useState<boolean>(() => {
    const initial = loadOfflineGuestStore();
    return Boolean(initial.profile && initial.profile.onboardingCompleted);
  });
  const guestStoreRef = useRef<OfflineGuestStore>(guestStore);
  guestStoreRef.current = guestStore;

  const [previewMode, setPreviewMode] = useState<RelationshipMode>('stranger');
  const [isTyping, setIsTyping] = useState(false);
  const [replyIdeas, setReplyIdeas] = useState<string[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<Error | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeSurface, setActiveSurface] = useState<'companion' | 'people' | 'admin'>('companion');
  const [aiCallState, setAiCallState] = useState<{ open: boolean; callType: CallType }>({
    open: false,
    callType: 'audio',
  });
  const [directRooms, setDirectRooms] = useState<DirectRoom[]>([]);
  const [pendingRoomId, setPendingRoomId] = useState<string | null>(null);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);
  const [insights, setInsights] = useState<ConversationInsights | null>(null);

  // Generation session token to cancel stale typing queues on reset or sign-out
  const sessionTokenRef = useRef(0);
  const openingTriggeredRef = useRef(false);
  const lastRetryActionRef = useRef<(() => void) | null>(null);
  const migrationInFlightRef = useRef(false);

  if (runtimeError) {
    throw runtimeError;
  }

  const isOfflineGuest = !user && offlineGuestActive;
  const activeProfile = user ? profile : isOfflineGuest ? guestStore.profile : null;
  const activeMessages = user ? messages : isOfflineGuest ? guestStore.messages : [];
  const activeMemories = user ? memories : isOfflineGuest ? guestStore.memories : [];

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setOfflineGuestActive(false);
      } else {
        sessionTokenRef.current += 1;
        openingTriggeredRef.current = false;
        setProfile(null);
        setProfileLoaded(false);
        setMessages([]);
        setMessagesLoaded(false);
        setMemories([]);
        setDirectRooms([]);
        setActiveSurface('companion');
        setPendingRoomId(null);
        setReplyIdeas([]);
        setIsTyping(false);
        setChatError(null);
        setInsights(null);
      }
    });
    return unsub;
  }, []);

  // Subscribe to Firestore profile, messages, memories, and direct rooms once authenticated
  useEffect(() => {
    if (!user) return;

    setProfileLoaded(false);
    setMessagesLoaded(false);

    const unsubProfile = subscribeUserProfile(
      user.uid,
      (nextProfile) => {
        setProfile(nextProfile);
        setProfileLoaded(true);
        if (nextProfile) {
          setPreviewMode(nextProfile.relationshipMode);
        }
      },
      (err) => setRuntimeError(err),
    );

    const unsubMessages = subscribeMessages(
      user.uid,
      (nextMessages) => {
        setMessages(nextMessages);
        setMessagesLoaded(true);
      },
      (err) => setRuntimeError(err),
    );

    const unsubMemories = subscribeMemories(
      user.uid,
      (nextMemories) => {
        setMemories(nextMemories);
      },
      (err) => setRuntimeError(err),
    );

    const unsubDirectRooms = subscribeDirectRooms(
      user.uid,
      (nextRooms) => {
        setDirectRooms(nextRooms);
      },
      (err) => setRuntimeError(err),
    );

    return () => {
      unsubProfile();
      unsubMessages();
      unsubMemories();
      unsubDirectRooms();
    };
  }, [user]);

  // If a guest upgrades to Google Sign-In, migrate their local offline profile, messages & memories to Cloud Firestore
  useEffect(() => {
    if (!user || !profileLoaded || !isOnline || migrationInFlightRef.current) return;
    const localGuest = loadOfflineGuestStore();
    if (!localGuest.profile || !localGuest.profile.onboardingCompleted) return;

    migrationInFlightRef.current = true;
    void (async () => {
      try {
        if (!profile) {
          await createUserProfile(user.uid, {
            userName: localGuest.profile!.userName,
            companionName: localGuest.profile!.companionName,
            companionGender: localGuest.profile!.companionGender ?? 'female',
            relationshipMode: localGuest.profile!.relationshipMode,
            personalityFlavor: localGuest.profile!.personalityFlavor,
            avatarId: localGuest.profile!.avatarId,
            chatLanguage: localGuest.profile!.chatLanguage ?? 'auto',
          });
          if (localGuest.profile!.conversationTurns > 0) {
            await setConversationTurns(user.uid, localGuest.profile!.conversationTurns);
          }
          for (const msg of localGuest.messages.slice(-60)) {
            await saveChatMessage(user.uid, {
              sender: msg.sender,
              text: msg.text,
              read: msg.read,
              modeAtTime: msg.modeAtTime,
            });
          }
        }
        for (const mem of localGuest.memories.slice(0, 30)) {
          await addUserMemory(user.uid, {
            content: mem.content,
            category: mem.category,
            source: mem.source,
          });
        }
        clearOfflineGuestStore();
        setGuestStore({ profile: null, messages: [], memories: [] });
      } catch {
        // Keep guest store intact if migration was interrupted
      } finally {
        migrationInFlightRef.current = false;
      }
    })();
  }, [user, profileLoaded, profile, isOnline]);

  // Auto-join if user opened a shared ?join=ROOMCODE invite link (requires internet + signed-in account)
  useEffect(() => {
    if (!user || !profile || !profile.onboardingCompleted || !isOnline) return;
    const params = new URLSearchParams(window.location.search);
    const rawJoin = params.get('join');
    if (!rawJoin) return;
    const code = normalizeInviteCode(rawJoin);
    if (code.length < 6) return;

    params.delete('join');
    const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
    window.history.replaceState({}, '', cleanUrl);

    void joinDirectRoomByCode({
      rawCode: code,
      uid: user.uid,
      userName: profile.userName,
    })
      .then((roomId) => {
        setPendingRoomId(roomId);
        setActiveSurface('people');
      })
      .catch(() => {
        setActiveSurface('people');
      });
  }, [user, profile, isOnline]);

  const persistCompanionBubble = useCallback(
    async (
      uid: string | null,
      mode: RelationshipMode,
      text: string,
    ) => {
      if (uid) {
        await saveChatMessage(uid, {
          sender: 'companion',
          text,
          read: true,
          modeAtTime: mode,
        });
      } else {
        const { store } = appendOfflineGuestMessage(guestStoreRef.current, {
          sender: 'companion',
          text,
          read: true,
          modeAtTime: mode,
        });
        guestStoreRef.current = store;
        setGuestStore(store);
      }
    },
    [],
  );

  const deliverPacedBubbles = useCallback(
    async (
      uid: string | null,
      mode: RelationshipMode,
      bubbles: string[],
      nextReplyIdeas: string[],
      token: number,
    ) => {
      setIsTyping(true);
      try {
        for (let i = 0; i < bubbles.length; i++) {
          const text = bubbles[i];
          const delay = computeTypingDelayMs(text, i === 0);
          await sleep(delay);
          if (sessionTokenRef.current !== token) {
            return;
          }
          await persistCompanionBubble(uid, mode, text);
          if (i < bubbles.length - 1) {
            await sleep(320);
            if (sessionTokenRef.current !== token) {
              return;
            }
          }
        }
        if (sessionTokenRef.current === token) {
          setReplyIdeas(nextReplyIdeas);
        }
      } finally {
        if (sessionTokenRef.current === token) {
          setIsTyping(false);
        }
      }
    },
    [persistCompanionBubble],
  );

  const triggerOpeningConversation = useCallback(
    async (
      uid: string | null,
      targetProfile: UserProfile,
      targetMemories: UserMemory[],
    ) => {
      const token = ++sessionTokenRef.current;
      setChatError(null);
      setReplyIdeas([]);
      setIsTyping(true);

      lastRetryActionRef.current = () => {
        void triggerOpeningConversation(uid, targetProfile, targetMemories);
      };

      try {
        let result: { bubbles: string[]; replyIdeas: string[] };

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          result = generateOfflineOpening({
            userName: targetProfile.userName,
            companionName: targetProfile.companionName,
            companionGender: targetProfile.companionGender ?? 'female',
            relationshipMode: targetProfile.relationshipMode,
            personalityFlavor: targetProfile.personalityFlavor,
            chatLanguage: targetProfile.chatLanguage ?? 'auto',
          });
        } else {
          try {
            result = await fetchOpeningMessages({
              userName: targetProfile.userName,
              companionName: targetProfile.companionName,
              companionGender: targetProfile.companionGender ?? 'female',
              relationshipMode: targetProfile.relationshipMode,
              personalityFlavor: targetProfile.personalityFlavor,
              chatLanguage: targetProfile.chatLanguage ?? 'auto',
              memories: targetMemories.map((m) => ({
                content: m.content,
                category: m.category,
              })),
              clientTime: getClientTimeContext(),
            });
          } catch (err) {
            if (isNetworkFailure(err)) {
              result = generateOfflineOpening({
                userName: targetProfile.userName,
                companionName: targetProfile.companionName,
                companionGender: targetProfile.companionGender ?? 'female',
                relationshipMode: targetProfile.relationshipMode,
                personalityFlavor: targetProfile.personalityFlavor,
                chatLanguage: targetProfile.chatLanguage ?? 'auto',
              });
            } else {
              throw err;
            }
          }
        }

        if (sessionTokenRef.current !== token) return;
        await deliverPacedBubbles(
          uid,
          targetProfile.relationshipMode,
          result.bubbles,
          result.replyIdeas,
          token,
        );
      } catch (err) {
        if (sessionTokenRef.current === token) {
          setIsTyping(false);
          setChatError(
            err instanceof Error ? err.message : 'Couldn’t reach her right now. Tap retry.',
          );
        }
      }
    },
    [deliverPacedBubbles],
  );

  // Trigger opening message automatically when a newly onboarded user enters an empty chat
  useEffect(() => {
    const readyForOpening = user
      ? profileLoaded && messagesLoaded && Boolean(profile?.onboardingCompleted)
      : isOfflineGuest && Boolean(guestStore.profile?.onboardingCompleted);

    if (
      readyForOpening &&
      activeProfile &&
      activeMessages.length === 0 &&
      !openingTriggeredRef.current &&
      !isTyping
    ) {
      openingTriggeredRef.current = true;
      void triggerOpeningConversation(user?.uid ?? null, activeProfile, activeMemories);
    }
  }, [
    user,
    profileLoaded,
    messagesLoaded,
    profile,
    isOfflineGuest,
    guestStore.profile,
    activeProfile,
    activeMessages.length,
    activeMemories,
    isTyping,
    triggerOpeningConversation,
  ]);

  const handleSignIn = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const handleContinueOffline = () => {
    setOfflineGuestActive(true);
  };

  const handleCompleteOnboarding = async (data: {
    userName: string;
    companionName: string;
    relationshipMode: RelationshipMode;
    personalityFlavor: PersonalityFlavor;
    avatarId: AvatarId;
    chatLanguage: ChatLanguage;
  }) => {
    openingTriggeredRef.current = false;
    if (user) {
      await createUserProfile(user.uid, data);
    } else {
      const nextStore = createOfflineGuestProfile(data);
      guestStoreRef.current = nextStore;
      setGuestStore(nextStore);
      setOfflineGuestActive(true);
    }
  };

  const handleSendMessage = useCallback(
    async (rawText: string) => {
      if (!activeProfile) return;
      const text = rawText.trim();
      if (!text) return;

      const uid = user?.uid ?? null;
      const token = ++sessionTokenRef.current;
      setChatError(null);
      setReplyIdeas([]);

      const currentHistory = activeMessages.slice(-24).map((m) => ({
        sender: m.sender,
        text: m.text,
      }));
      const nextTurns = (activeProfile.conversationTurns ?? 0) + 1;

      let savedMsgId: string | null = null;
      try {
        if (uid) {
          savedMsgId = await saveChatMessage(uid, {
            sender: 'user',
            text,
            read: false,
            modeAtTime: activeProfile.relationshipMode,
          });
          void setConversationTurns(uid, nextTurns);
        } else {
          const { store, messageId } = appendOfflineGuestMessage(guestStoreRef.current, {
            sender: 'user',
            text,
            read: false,
            modeAtTime: activeProfile.relationshipMode,
          });
          savedMsgId = messageId;
          const updated = updateOfflineGuestProfile(store, { conversationTurns: nextTurns });
          guestStoreRef.current = updated;
          setGuestStore(updated);
        }
      } catch (err) {
        setChatError(err instanceof Error ? err.message : 'Could not send message.');
        return;
      }

      const requestReply = async () => {
        const replyToken = sessionTokenRef.current;
        setChatError(null);

        // Brief realistic pause before she reads the text and starts typing
        await sleep(550);
        if (sessionTokenRef.current !== replyToken) return;
        if (savedMsgId) {
          if (uid) {
            void markMessageAsRead(uid, savedMsgId);
          } else {
            const readStore = markOfflineGuestMessageRead(guestStoreRef.current, savedMsgId);
            guestStoreRef.current = readStore;
            setGuestStore(readStore);
          }
        }

        setIsTyping(true);
        try {
          let result: {
            bubbles: string[];
            replyIdeas: string[];
            newMemories?: Array<{ content: string; category: MemoryCategory }>;
          };

          const buildLocalFallback = () =>
            generateOfflineReply({
              userName: activeProfile.userName,
              companionName: activeProfile.companionName,
              companionGender: activeProfile.companionGender ?? 'female',
              relationshipMode: activeProfile.relationshipMode,
              personalityFlavor: activeProfile.personalityFlavor,
              chatLanguage: activeProfile.chatLanguage ?? 'auto',
              userMessage: text,
              memories: activeMemories.map((m) => ({
                content: m.content,
                category: m.category,
              })),
              conversationTurns: nextTurns,
            });

          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            result = buildLocalFallback();
          } else {
            try {
              result = await fetchCompanionReply({
                userName: activeProfile.userName,
                companionName: activeProfile.companionName,
                companionGender: activeProfile.companionGender ?? 'female',
                relationshipMode: activeProfile.relationshipMode,
                personalityFlavor: activeProfile.personalityFlavor,
                chatLanguage: activeProfile.chatLanguage ?? 'auto',
                memories: activeMemories.map((m) => ({
                  content: m.content,
                  category: m.category,
                })),
                history: currentHistory,
                userMessage: text,
                conversationTurns: nextTurns,
                clientTime: getClientTimeContext(),
              });
            } catch (err) {
              if (isNetworkFailure(err)) {
                result = buildLocalFallback();
              } else {
                throw err;
              }
            }
          }

          // Persist any newly extracted memories returned inline (zero extra API calls)
          if (Array.isArray(result.newMemories) && result.newMemories.length > 0) {
            void (async () => {
              for (const item of result.newMemories ?? []) {
                const duplicate = activeMemories.some(
                  (m) => m.content.toLowerCase().trim() === item.content.toLowerCase().trim(),
                );
                if (!duplicate) {
                  try {
                    if (uid) {
                      await addUserMemory(uid, {
                        content: item.content,
                        category: item.category,
                        source: 'auto',
                      });
                    } else {
                      const nextStore = addOfflineGuestMemory(guestStoreRef.current, {
                        content: item.content,
                        category: item.category,
                        source: 'auto',
                      });
                      guestStoreRef.current = nextStore;
                      setGuestStore(nextStore);
                    }
                  } catch {
                    // Keep chat flow uninterrupted
                  }
                }
              }
            })();
          }

          if (sessionTokenRef.current !== replyToken) return;
          await deliverPacedBubbles(
            uid,
            activeProfile.relationshipMode,
            result.bubbles,
            result.replyIdeas,
            replyToken,
          );
        } catch (err) {
          if (sessionTokenRef.current === replyToken) {
            setIsTyping(false);
            setChatError(
              err instanceof Error ? err.message : 'Connection hiccup. Tap retry to get her reply.',
            );
          }
        }
      };

      lastRetryActionRef.current = () => {
        void requestReply();
      };

      if (sessionTokenRef.current === token) {
        await requestReply();
      }
    },
    [user, activeProfile, activeMessages, activeMemories, deliverPacedBubbles],
  );

  const loadInsights = useCallback(async () => {
    if (!activeProfile) return;
    const userCount = activeMessages.filter((m) => m.sender === 'user').length;
    if (userCount < 2) {
      setInsights(null);
      setInsightsError(null);
      return;
    }

    const recentHistory = activeMessages.slice(-30).map((m) => ({
      sender: m.sender,
      text: m.text,
    }));

    setInsightsLoading(true);
    setInsightsError(null);
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setInsights(generateOfflineInsights({ history: recentHistory }));
        return;
      }
      try {
        const result = await fetchConversationInsights({
          userName: activeProfile.userName,
          companionName: activeProfile.companionName,
          relationshipMode: activeProfile.relationshipMode,
          chatLanguage: activeProfile.chatLanguage ?? 'auto',
          history: recentHistory,
        });
        setInsights(result);
      } catch (err) {
        if (isNetworkFailure(err)) {
          setInsights(generateOfflineInsights({ history: recentHistory }));
        } else {
          throw err;
        }
      }
    } catch (err) {
      setInsightsError(
        err instanceof Error ? err.message : 'Unable to generate insights right now.',
      );
    } finally {
      setInsightsLoading(false);
    }
  }, [activeProfile, activeMessages]);

  const handleOpenInsights = () => {
    setInsightsOpen(true);
    void loadInsights();
  };

  const handleUpdatePersona = async (
    updates: Partial<{
      userName: string;
      companionName: string;
      companionGender: CompanionGender;
      relationshipMode: RelationshipMode;
      personalityFlavor: PersonalityFlavor;
      avatarId: AvatarId;
      chatLanguage: ChatLanguage;
    }>,
  ) => {
    if (user) {
      await updateUserPersona(user.uid, updates);
    } else {
      const next = updateOfflineGuestProfile(guestStoreRef.current, updates);
      guestStoreRef.current = next;
      setGuestStore(next);
      if (updates.relationshipMode) {
        setPreviewMode(updates.relationshipMode);
      }
    }
  };

  const handleAddMemory = async (content: string, category: MemoryCategory) => {
    if (user) {
      await addUserMemory(user.uid, { content, category, source: 'manual' });
    } else {
      const next = addOfflineGuestMemory(guestStoreRef.current, {
        content,
        category,
        source: 'manual',
      });
      guestStoreRef.current = next;
      setGuestStore(next);
    }
  };

  const handleEditMemory = async (id: string, content: string, category: MemoryCategory) => {
    if (user) {
      await updateUserMemory(user.uid, id, { content, category });
    } else {
      const next = editOfflineGuestMemory(guestStoreRef.current, id, { content, category });
      guestStoreRef.current = next;
      setGuestStore(next);
    }
  };

  const handleDeleteMemory = async (id: string) => {
    if (user) {
      await deleteUserMemory(user.uid, id);
    } else {
      const next = removeOfflineGuestMemory(guestStoreRef.current, id);
      guestStoreRef.current = next;
      setGuestStore(next);
    }
  };

  const handleStartFresh = async (alsoClearMemories: boolean) => {
    if (!activeProfile) return;
    sessionTokenRef.current += 1;
    openingTriggeredRef.current = true;
    setIsTyping(false);
    setReplyIdeas([]);
    setChatError(null);
    setInsights(null);

    if (user) {
      await clearAllMessages(user.uid);
      if (alsoClearMemories) {
        await clearAllMemories(user.uid);
      }
      await setConversationTurns(user.uid, 0);
    } else {
      const nextStore: OfflineGuestStore = {
        profile: { ...activeProfile, conversationTurns: 0, updatedAtMs: Date.now() },
        messages: [],
        memories: alsoClearMemories ? [] : guestStoreRef.current.memories,
      };
      saveOfflineGuestStore(nextStore);
      guestStoreRef.current = nextStore;
      setGuestStore(nextStore);
    }

    const remainingMemories = alsoClearMemories ? [] : activeMemories;
    void triggerOpeningConversation(
      user?.uid ?? null,
      { ...activeProfile, conversationTurns: 0 },
      remainingMemories,
    );
  };

  const handleSignOut = async () => {
    setDrawerOpen(false);
    if (user) {
      await signOut(auth);
    } else {
      clearOfflineGuestStore();
      setGuestStore({ profile: null, messages: [], memories: [] });
      setOfflineGuestActive(false);
    }
  };

  const handleUpgradeGuestToCloud = async () => {
    if (!isOnline) {
      throw new Error('Connect to the internet to sign in and sync your chats to the cloud.');
    }
    await signInWithPopup(auth, googleProvider);
  };

  const activeMode: RelationshipMode = activeProfile?.relationshipMode ?? previewMode;
  const activeTheme = RELATIONSHIP_MODES[activeMode];
  const isInitialLoading = !authReady || (Boolean(user) && !profileLoaded);
  const showChat = Boolean(activeProfile && activeProfile.onboardingCompleted);
  const isAdmin = Boolean(
    user?.emailVerified && user?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase(),
  );
  const isWideAdminView = showChat && isAdmin && activeSurface === 'admin';

  const defaultGoogleFirstName =
    user?.displayName?.trim().split(/\s+/)[0]?.slice(0, 40) ?? '';

  return (
    <div className="relative min-h-dvh w-full bg-[#0E0C12] text-[#F5F3F7] flex items-center justify-center overflow-hidden sm:py-5 sm:px-4">
      <AmbientGlow mode={activeMode} />

      {/* Centered vertical frame for intimate chat (460px), expanding smoothly to 1140px for Owner Admin Dashboard */}
      <main
        className={`relative z-10 w-full h-dvh sm:h-[min(860px,calc(100dvh-2.5rem))] ${
          isWideAdminView ? 'sm:max-w-[1140px]' : 'sm:max-w-[460px]'
        } sm:rounded-[34px] flex flex-col overflow-hidden bg-[#0E0C12]/75 sm:backdrop-blur-2xl sm:border sm:border-white/[0.08] transition-all duration-500`}
        style={{
          boxShadow: `0 28px 90px -24px rgba(0, 0, 0, 0.85), 0 0 80px -30px ${activeTheme.glowRgba}`,
        }}
      >
        {/* Subtle top radial wash inside the frame */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[380px] h-[220px] rounded-full blur-[70px] opacity-70 transition-all duration-700"
          style={{
            background: `radial-gradient(circle, ${activeTheme.glowRgba} 0%, rgba(14, 12, 18, 0) 75%)`,
          }}
        />

        {isInitialLoading ? (
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center gap-3 p-6">
            <div className="w-11 h-11 rounded-2xl glass-surface flex items-center justify-center">
              <Moon
                className="w-5 h-5 animate-pulse"
                style={{ color: activeTheme.secondaryHex }}
              />
            </div>
            <p className="text-xs text-[#9A94A6]">Opening your private space...</p>
          </div>
        ) : showChat && activeProfile ? (
          <>
            {isWideAdminView ? (
              <AdminDashboard
                ownerEmail={user!.email ?? ADMIN_EMAIL}
                onBack={() => setActiveSurface('companion')}
              />
            ) : activeSurface === 'people' && user ? (
              <PeopleMessenger
                uid={user.uid}
                profile={activeProfile}
                rooms={directRooms}
                initialRoomId={pendingRoomId}
                onClearInitialRoomId={() => setPendingRoomId(null)}
                onBackToCompanion={() => setActiveSurface('companion')}
                isOnline={isOnline}
                justReconnected={justReconnected}
              />
            ) : (
              <ChatView
                profile={activeProfile}
                messages={activeMessages}
                isTyping={isTyping}
                replyIdeas={replyIdeas}
                chatError={chatError}
                onSendMessage={handleSendMessage}
                onDismissReplyIdeas={() => setReplyIdeas([])}
                onRetryLastError={() => lastRetryActionRef.current?.()}
                onOpenDrawer={() => setDrawerOpen(true)}
                onOpenPeopleMessenger={() => setActiveSurface('people')}
                onStartAiCall={(callType) => setAiCallState({ open: true, callType })}
                isAdmin={isAdmin}
                onOpenAdminDashboard={() => setActiveSurface('admin')}
                hasPeopleActivity={directRooms.some(
                  (r) => Boolean(r.lastMessageSenderId) && r.lastMessageSenderId !== user?.uid,
                )}
                isOnline={isOnline}
                justReconnected={justReconnected}
                isOfflineGuest={isOfflineGuest}
              />
            )}

            <AiCallModal
              open={aiCallState.open}
              initialCallType={aiCallState.callType}
              profile={activeProfile}
              memories={activeMemories}
              onUpdateGender={(companionGender) => handleUpdatePersona({ companionGender })}
              onClose={() => setAiCallState((prev) => ({ ...prev, open: false }))}
            />

            <MemoriesSettingsDrawer
              open={drawerOpen}
              profile={activeProfile}
              memories={activeMemories}
              userEmail={user?.email ?? null}
              onClose={() => setDrawerOpen(false)}
              onOpenInsights={handleOpenInsights}
              onUpdatePersona={handleUpdatePersona}
              onAddMemory={handleAddMemory}
              onEditMemory={handleEditMemory}
              onDeleteMemory={handleDeleteMemory}
              onStartFresh={handleStartFresh}
              onSignOut={handleSignOut}
              isOnline={isOnline}
              isOfflineGuest={isOfflineGuest}
              onUpgradeGuestToCloud={handleUpgradeGuestToCloud}
            />

            <InsightsModal
              open={insightsOpen}
              mode={activeProfile.relationshipMode}
              loading={insightsLoading}
              error={insightsError}
              insights={insights}
              userMessageCount={activeMessages.filter((m) => m.sender === 'user').length}
              onClose={() => setInsightsOpen(false)}
              onRefresh={() => void loadInsights()}
            />
          </>
        ) : (
          <OnboardingFlow
            isAuthenticated={Boolean(user)}
            isOfflineGuest={offlineGuestActive}
            isOnline={isOnline}
            authLoading={!authReady}
            defaultUserName={defaultGoogleFirstName}
            selectedMode={previewMode}
            onModePreviewChange={setPreviewMode}
            onSignIn={handleSignIn}
            onContinueOffline={handleContinueOffline}
            onComplete={handleCompleteOnboarding}
          />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MoonlitApp />
    </ErrorBoundary>
  );
}
