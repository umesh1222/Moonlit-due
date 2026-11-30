import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  getFirestore,
  doc,
  getDocFromServer,
  collection,
  query,
  where,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  serverTimestamp,
  writeBatch,
  type Firestore,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  VALIDATION_LIMITS,
  type AvatarId,
  type ChatLanguage,
  type ChatMessage,
  type CompanionGender,
  type DirectRoom,
  type MemoryCategory,
  type MemorySource,
  type PersonalityFlavor,
  type RelationshipMode,
  type UserMemory,
  type UserProfile,
} from '../types';

const app = initializeApp(firebaseConfig);

let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firebaseConfig.firestoreDatabaseId,
  );
} catch {
  dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

export const db = dbInstance;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && !navigator.onLine;
}

export async function commitOfflineSafe(
  writePromise: Promise<unknown>,
  onBackgroundError?: (err: unknown) => void,
): Promise<void> {
  if (isBrowserOffline()) {
    writePromise.catch((err) => {
      onBackgroundError?.(err);
    });
    await new Promise((resolve) => setTimeout(resolve, 35));
    return;
  }
  await writePromise;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  if (isBrowserOffline()) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

function sanitizeText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

function timestampToMs(ts: unknown): number {
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      const data = snapshot.data({ serverTimestamps: 'estimate' });
      onData({
        userId: String(data.userId ?? uid),
        userName: String(data.userName ?? ''),
        companionName: String(data.companionName ?? 'Maya'),
        companionGender: data.companionGender === 'male' ? 'male' : 'female',
        relationshipMode: (data.relationshipMode as RelationshipMode) ?? 'stranger',
        personalityFlavor: (data.personalityFlavor as PersonalityFlavor) ?? 'warm_listener',
        avatarId: (data.avatarId as AvatarId) ?? 'cafe_warmth',
        chatLanguage: (data.chatLanguage as ChatLanguage) ?? 'auto',
        onboardingCompleted: Boolean(data.onboardingCompleted),
        conversationTurns: typeof data.conversationTurns === 'number' ? data.conversationTurns : 0,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    },
  );
}

export async function createUserProfile(
  uid: string,
  input: {
    userName: string;
    companionName: string;
    companionGender?: CompanionGender;
    relationshipMode: RelationshipMode;
    personalityFlavor: PersonalityFlavor;
    avatarId: AvatarId;
    chatLanguage: ChatLanguage;
  },
): Promise<void> {
  const path = `users/${uid}`;
  const safeUserName = sanitizeText(input.userName, VALIDATION_LIMITS.MAX_NAME_LENGTH) || 'You';
  const safeCompanionName =
    sanitizeText(input.companionName, VALIDATION_LIMITS.MAX_NAME_LENGTH) || 'Maya';
  try {
    await commitOfflineSafe(
      setDoc(doc(db, 'users', uid), {
        userId: uid,
        userName: safeUserName,
        companionName: safeCompanionName,
        companionGender: input.companionGender === 'male' ? 'male' : 'female',
        relationshipMode: input.relationshipMode,
        personalityFlavor: input.personalityFlavor,
        avatarId: input.avatarId,
        chatLanguage: input.chatLanguage,
        onboardingCompleted: true,
        conversationTurns: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserPersona(
  uid: string,
  updates: Partial<{
    userName: string;
    companionName: string;
    companionGender: CompanionGender;
    relationshipMode: RelationshipMode;
    personalityFlavor: PersonalityFlavor;
    avatarId: AvatarId;
    chatLanguage: ChatLanguage;
    onboardingCompleted: boolean;
  }>,
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.userName === 'string') {
    const clean = sanitizeText(updates.userName, VALIDATION_LIMITS.MAX_NAME_LENGTH);
    if (clean.length > 0) payload.userName = clean;
  }
  if (typeof updates.companionName === 'string') {
    const clean = sanitizeText(updates.companionName, VALIDATION_LIMITS.MAX_NAME_LENGTH);
    if (clean.length > 0) payload.companionName = clean;
  }
  if (updates.companionGender === 'female' || updates.companionGender === 'male') {
    payload.companionGender = updates.companionGender;
  }
  if (updates.relationshipMode) payload.relationshipMode = updates.relationshipMode;
  if (updates.personalityFlavor) payload.personalityFlavor = updates.personalityFlavor;
  if (updates.avatarId) payload.avatarId = updates.avatarId;
  if (updates.chatLanguage) payload.chatLanguage = updates.chatLanguage;
  if (typeof updates.onboardingCompleted === 'boolean') {
    payload.onboardingCompleted = updates.onboardingCompleted;
  }

  try {
    await commitOfflineSafe(updateDoc(doc(db, 'users', uid), payload));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setConversationTurns(uid: string, turns: number): Promise<void> {
  const path = `users/${uid}`;
  const safeTurns = Math.max(0, Math.min(100000, Math.floor(turns)));
  try {
    await commitOfflineSafe(
      updateDoc(doc(db, 'users', uid), {
        conversationTurns: safeTurns,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeMessages(
  uid: string,
  onData: (messages: ChatMessage[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/messages`;
  const q = query(collection(db, 'users', uid, 'messages'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ChatMessage[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data({ serverTimestamps: 'estimate' });
        return {
          id: docSnap.id,
          userId: String(data.userId ?? uid),
          sender: data.sender === 'user' ? 'user' : 'companion',
          text: String(data.text ?? ''),
          read: Boolean(data.read),
          modeAtTime: (data.modeAtTime as RelationshipMode) ?? 'stranger',
          createdAtMs: timestampToMs(data.createdAt),
          pendingSync: docSnap.metadata.hasPendingWrites,
        };
      });
      list.sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    },
  );
}

export async function saveChatMessage(
  uid: string,
  input: {
    sender: 'user' | 'companion';
    text: string;
    read: boolean;
    modeAtTime: RelationshipMode;
  },
): Promise<string> {
  const path = `users/${uid}/messages`;
  const cleanText = sanitizeText(input.text, VALIDATION_LIMITS.MAX_MESSAGE_LENGTH);
  if (!cleanText) {
    throw new Error('Cannot save an empty message.');
  }
  try {
    const newRef = doc(collection(db, 'users', uid, 'messages'));
    await commitOfflineSafe(
      setDoc(newRef, {
        userId: uid,
        sender: input.sender,
        text: cleanText,
        read: input.read,
        modeAtTime: input.modeAtTime,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markMessageAsRead(uid: string, messageId: string): Promise<void> {
  const path = `users/${uid}/messages/${messageId}`;
  try {
    await commitOfflineSafe(
      updateDoc(doc(db, 'users', uid, 'messages', messageId), {
        read: true,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function clearAllMessages(uid: string): Promise<void> {
  const path = `users/${uid}/messages`;
  try {
    const q = query(collection(db, 'users', uid, 'messages'), where('userId', '==', uid));
    const snapshot = await getDocs(q);
    if (snapshot.empty) return;
    const docs = snapshot.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await commitOfflineSafe(batch.commit());
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeMemories(
  uid: string,
  onData: (memories: UserMemory[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/memories`;
  const q = query(collection(db, 'users', uid, 'memories'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: UserMemory[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data({ serverTimestamps: 'estimate' });
        return {
          id: docSnap.id,
          userId: String(data.userId ?? uid),
          content: String(data.content ?? ''),
          category: (data.category as MemoryCategory) ?? 'interest',
          source: (data.source as MemorySource) ?? 'auto',
          createdAtMs: timestampToMs(data.createdAt),
          updatedAtMs: timestampToMs(data.updatedAt),
        };
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    },
  );
}

export async function addUserMemory(
  uid: string,
  input: {
    content: string;
    category: MemoryCategory;
    source: MemorySource;
  },
): Promise<string> {
  const path = `users/${uid}/memories`;
  const cleanContent = sanitizeText(input.content, VALIDATION_LIMITS.MAX_MEMORY_LENGTH);
  if (!cleanContent) {
    throw new Error('Memory text cannot be empty.');
  }
  try {
    const newRef = doc(collection(db, 'users', uid, 'memories'));
    await commitOfflineSafe(
      setDoc(newRef, {
        userId: uid,
        content: cleanContent,
        category: input.category,
        source: input.source,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserMemory(
  uid: string,
  memoryId: string,
  input: {
    content: string;
    category: MemoryCategory;
  },
): Promise<void> {
  const path = `users/${uid}/memories/${memoryId}`;
  const cleanContent = sanitizeText(input.content, VALIDATION_LIMITS.MAX_MEMORY_LENGTH);
  if (!cleanContent) {
    throw new Error('Memory text cannot be empty.');
  }
  try {
    await commitOfflineSafe(
      updateDoc(doc(db, 'users', uid, 'memories', memoryId), {
        content: cleanContent,
        category: input.category,
        source: 'manual',
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserMemory(uid: string, memoryId: string): Promise<void> {
  const path = `users/${uid}/memories/${memoryId}`;
  try {
    await commitOfflineSafe(deleteDoc(doc(db, 'users', uid, 'memories', memoryId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearAllMemories(uid: string): Promise<void> {
  const path = `users/${uid}/memories`;
  try {
    const q = query(collection(db, 'users', uid, 'memories'), where('userId', '==', uid));
    const snapshot = await getDocs(q);
    if (snapshot.empty) return;
    const docs = snapshot.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await commitOfflineSafe(batch.commit());
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeAllUsersForAdmin(
  onData: (members: UserProfile[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'users';
  return onSnapshot(
    collection(db, 'users'),
    (snapshot) => {
      const list: UserProfile[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          userId: String(data.userId ?? docSnap.id),
          userName: String(data.userName ?? 'Member'),
          companionName: String(data.companionName ?? 'Maya'),
          companionGender: data.companionGender === 'male' ? 'male' : 'female',
          relationshipMode: (data.relationshipMode as RelationshipMode) ?? 'stranger',
          personalityFlavor: (data.personalityFlavor as PersonalityFlavor) ?? 'warm_listener',
          avatarId: (data.avatarId as AvatarId) ?? 'cafe_warmth',
          chatLanguage: (data.chatLanguage as ChatLanguage) ?? 'auto',
          onboardingCompleted: Boolean(data.onboardingCompleted),
          conversationTurns: typeof data.conversationTurns === 'number' ? data.conversationTurns : 0,
          createdAtMs: timestampToMs(data.createdAt),
          updatedAtMs: timestampToMs(data.updatedAt),
        };
      });
      list.sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    },
  );
}

export function subscribeAllDirectRoomsForAdmin(
  onData: (rooms: DirectRoom[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'directRooms';
  return onSnapshot(
    collection(db, 'directRooms'),
    (snapshot) => {
      const list: DirectRoom[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const namesRaw =
          d.participantNames && typeof d.participantNames === 'object' ? d.participantNames : {};
        const participantNames: Record<string, string> = {};
        for (const [k, v] of Object.entries(namesRaw as Record<string, unknown>)) {
          if (typeof v === 'string') participantNames[k] = v;
        }
        return {
          id: docSnap.id,
          roomId: String(d.roomId ?? docSnap.id),
          roomName: String(d.roomName ?? 'Direct Chat'),
          createdBy: String(d.createdBy ?? ''),
          participantIds: Array.isArray(d.participantIds)
            ? d.participantIds.filter((x): x is string => typeof x === 'string')
            : [],
          participantNames,
          isJoinable: Boolean(d.isJoinable),
          lastMessageText: String(d.lastMessageText ?? ''),
          lastMessageSenderId: String(d.lastMessageSenderId ?? ''),
          lastMessageAtMs: typeof d.lastMessageAtMs === 'number' ? d.lastMessageAtMs : 0,
          typingUserId: String(d.typingUserId ?? ''),
          typingUpdatedAtMs: typeof d.typingUpdatedAtMs === 'number' ? d.typingUpdatedAtMs : 0,
          createdAtMs: timestampToMs(d.createdAt),
          updatedAtMs: timestampToMs(d.updatedAt),
        };
      });
      list.sort((a, b) => (b.lastMessageAtMs || b.updatedAtMs) - (a.lastMessageAtMs || a.updatedAtMs));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    },
  );
}
