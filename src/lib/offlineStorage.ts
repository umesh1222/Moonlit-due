import type {
  AvatarId,
  ChatLanguage,
  ChatMessage,
  CompanionGender,
  MemoryCategory,
  MemorySource,
  PersonalityFlavor,
  RelationshipMode,
  UserMemory,
  UserProfile,
} from '../types';
import { VALIDATION_LIMITS } from '../types';

const GUEST_STORAGE_KEY = 'moonlit_offline_guest_v1';

export interface OfflineGuestStore {
  profile: UserProfile | null;
  messages: ChatMessage[];
  memories: UserMemory[];
}

function emptyStore(): OfflineGuestStore {
  return {
    profile: null,
    messages: [],
    memories: [],
  };
}

function createLocalId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function loadOfflineGuestStore(): OfflineGuestStore {
  if (typeof window === 'undefined') return emptyStore();
  try {
    const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as Partial<OfflineGuestStore>;
    return {
      profile: parsed.profile ?? null,
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      memories: Array.isArray(parsed.memories) ? parsed.memories : [],
    };
  } catch {
    return emptyStore();
  }
}

export function saveOfflineGuestStore(store: OfflineGuestStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function clearOfflineGuestStore(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(GUEST_STORAGE_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
}

export function hasOfflineGuestData(): boolean {
  const store = loadOfflineGuestStore();
  return Boolean(store.profile && store.profile.onboardingCompleted);
}

export function createOfflineGuestProfile(input: {
  userName: string;
  companionName: string;
  companionGender?: CompanionGender;
  relationshipMode: RelationshipMode;
  personalityFlavor: PersonalityFlavor;
  avatarId: AvatarId;
  chatLanguage: ChatLanguage;
}): OfflineGuestStore {
  const now = Date.now();
  const profile: UserProfile = {
    userId: 'offline_local_user',
    userName: input.userName.trim().slice(0, VALIDATION_LIMITS.MAX_NAME_LENGTH) || 'You',
    companionName:
      input.companionName.trim().slice(0, VALIDATION_LIMITS.MAX_NAME_LENGTH) || 'Maya',
    companionGender: input.companionGender === 'male' ? 'male' : 'female',
    relationshipMode: input.relationshipMode,
    personalityFlavor: input.personalityFlavor,
    avatarId: input.avatarId,
    chatLanguage: input.chatLanguage,
    onboardingCompleted: true,
    conversationTurns: 0,
    createdAtMs: now,
    updatedAtMs: now,
  };
  const next: OfflineGuestStore = {
    profile,
    messages: [],
    memories: [],
  };
  saveOfflineGuestStore(next);
  return next;
}

export function appendOfflineGuestMessage(
  store: OfflineGuestStore,
  input: {
    sender: 'user' | 'companion';
    text: string;
    read: boolean;
    modeAtTime: RelationshipMode;
  },
): { store: OfflineGuestStore; messageId: string } {
  const cleanText = input.text.trim().slice(0, VALIDATION_LIMITS.MAX_MESSAGE_LENGTH);
  const messageId = createLocalId('msg');
  const nextMessage: ChatMessage = {
    id: messageId,
    userId: 'offline_local_user',
    sender: input.sender,
    text: cleanText,
    read: input.read,
    modeAtTime: input.modeAtTime,
    createdAtMs: Date.now(),
    pendingSync: true,
  };
  const nextStore: OfflineGuestStore = {
    ...store,
    messages: [...store.messages, nextMessage].slice(-300),
  };
  saveOfflineGuestStore(nextStore);
  return { store: nextStore, messageId };
}

export function markOfflineGuestMessageRead(
  store: OfflineGuestStore,
  messageId: string,
): OfflineGuestStore {
  const nextStore: OfflineGuestStore = {
    ...store,
    messages: store.messages.map((m) => (m.id === messageId ? { ...m, read: true } : m)),
  };
  saveOfflineGuestStore(nextStore);
  return nextStore;
}

export function updateOfflineGuestProfile(
  store: OfflineGuestStore,
  updates: Partial<{
    userName: string;
    companionName: string;
    companionGender: CompanionGender;
    relationshipMode: RelationshipMode;
    personalityFlavor: PersonalityFlavor;
    avatarId: AvatarId;
    chatLanguage: ChatLanguage;
    conversationTurns: number;
  }>,
): OfflineGuestStore {
  if (!store.profile) return store;
  const nextStore: OfflineGuestStore = {
    ...store,
    profile: {
      ...store.profile,
      ...updates,
      updatedAtMs: Date.now(),
    },
  };
  saveOfflineGuestStore(nextStore);
  return nextStore;
}

export function addOfflineGuestMemory(
  store: OfflineGuestStore,
  input: { content: string; category: MemoryCategory; source: MemorySource },
): OfflineGuestStore {
  const clean = input.content.trim().slice(0, VALIDATION_LIMITS.MAX_MEMORY_LENGTH);
  if (!clean) return store;
  const now = Date.now();
  const nextMemory: UserMemory = {
    id: createLocalId('mem'),
    userId: 'offline_local_user',
    content: clean,
    category: input.category,
    source: input.source,
    createdAtMs: now,
    updatedAtMs: now,
  };
  const nextStore: OfflineGuestStore = {
    ...store,
    memories: [nextMemory, ...store.memories],
  };
  saveOfflineGuestStore(nextStore);
  return nextStore;
}

export function editOfflineGuestMemory(
  store: OfflineGuestStore,
  memoryId: string,
  input: { content: string; category: MemoryCategory },
): OfflineGuestStore {
  const clean = input.content.trim().slice(0, VALIDATION_LIMITS.MAX_MEMORY_LENGTH);
  if (!clean) return store;
  const nextStore: OfflineGuestStore = {
    ...store,
    memories: store.memories.map((m) =>
      m.id === memoryId
        ? { ...m, content: clean, category: input.category, source: 'manual', updatedAtMs: Date.now() }
        : m,
    ),
  };
  saveOfflineGuestStore(nextStore);
  return nextStore;
}

export function removeOfflineGuestMemory(
  store: OfflineGuestStore,
  memoryId: string,
): OfflineGuestStore {
  const nextStore: OfflineGuestStore = {
    ...store,
    memories: store.memories.filter((m) => m.id !== memoryId),
  };
  saveOfflineGuestStore(nextStore);
  return nextStore;
}
