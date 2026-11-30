import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  commitOfflineSafe,
  db,
  handleFirestoreError,
  isBrowserOffline,
  OperationType,
} from './firebase';
import { VALIDATION_LIMITS, type DirectMessage, type DirectRoom } from '../types';

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteCode(length = 8): string {
  let code = '';
  const values = new Uint32Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(values);
    for (let i = 0; i < length; i++) {
      code += INVITE_ALPHABET[values[i] % INVITE_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < length; i++) {
      code += INVITE_ALPHABET[Math.floor(Math.random() * INVITE_ALPHABET.length)];
    }
  }
  return code;
}

export function normalizeInviteCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
}

function timestampToMs(ts: unknown): number {
  if (
    ts &&
    typeof ts === 'object' &&
    'toMillis' in ts &&
    typeof (ts as Timestamp).toMillis === 'function'
  ) {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export function subscribeDirectRooms(
  uid: string,
  onData: (rooms: DirectRoom[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'directRooms';
  const q = query(collection(db, 'directRooms'), where('participantIds', 'array-contains', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: DirectRoom[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data({ serverTimestamps: 'estimate' });
        const namesRaw = d.participantNames && typeof d.participantNames === 'object' ? d.participantNames : {};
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

export async function createDirectRoom(params: {
  uid: string;
  userName: string;
  roomName: string;
}): Promise<string> {
  const roomId = generateInviteCode(8);
  const path = `directRooms/${roomId}`;
  const safeRoomName = params.roomName.trim().slice(0, 60) || 'Private Chat';
  const safeUserName = params.userName.trim().slice(0, VALIDATION_LIMITS.MAX_NAME_LENGTH) || 'You';
  const nowMs = Date.now();

  try {
    await commitOfflineSafe(
      setDoc(doc(db, 'directRooms', roomId), {
        roomId,
        roomName: safeRoomName,
        createdBy: params.uid,
        participantIds: [params.uid],
        participantNames: { [params.uid]: safeUserName },
        isJoinable: true,
        lastMessageText: '',
        lastMessageSenderId: '',
        lastMessageAtMs: nowMs,
        typingUserId: '',
        typingUpdatedAtMs: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    return roomId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinDirectRoomByCode(params: {
  rawCode: string;
  uid: string;
  userName: string;
}): Promise<string> {
  if (isBrowserOffline()) {
    throw new Error('Joining a new invite code requires an internet connection.');
  }
  const roomId = normalizeInviteCode(params.rawCode);
  if (roomId.length < 6) {
    throw new Error('Please enter a valid 6–12 character invite code.');
  }

  const path = `directRooms/${roomId}`;
  const roomRef = doc(db, 'directRooms', roomId);

  let snap;
  try {
    snap = await getDoc(roomRef);
  } catch (error) {
    throw new Error('Chat room not found or invites are currently locked.');
  }

  if (!snap.exists()) {
    throw new Error('No chat room matches that invite code. Double-check the code and try again.');
  }

  const data = snap.data();
  const existingIds: string[] = Array.isArray(data.participantIds) ? data.participantIds : [];
  if (existingIds.includes(params.uid)) {
    return roomId;
  }

  if (!data.isJoinable) {
    throw new Error('This chat room is locked and not accepting new participants.');
  }

  if (existingIds.length >= 10) {
    throw new Error('This chat room has reached its maximum of 10 participants.');
  }

  const existingNames: Record<string, string> =
    data.participantNames && typeof data.participantNames === 'object'
      ? { ...(data.participantNames as Record<string, string>) }
      : {};
  const safeUserName = params.userName.trim().slice(0, VALIDATION_LIMITS.MAX_NAME_LENGTH) || 'Friend';

  try {
    await updateDoc(roomRef, {
      participantIds: [...existingIds, params.uid],
      participantNames: {
        ...existingNames,
        [params.uid]: safeUserName,
      },
      updatedAt: serverTimestamp(),
    });
    return roomId;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeDirectMessages(
  roomId: string,
  onData: (messages: DirectMessage[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = `directRooms/${roomId}/messages`;
  const q = query(collection(db, 'directRooms', roomId, 'messages'), where('roomId', '==', roomId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: DirectMessage[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data({ serverTimestamps: 'estimate' });
        return {
          id: docSnap.id,
          roomId: String(d.roomId ?? roomId),
          senderId: String(d.senderId ?? ''),
          senderName: String(d.senderName ?? 'Friend'),
          text: String(d.text ?? ''),
          readBy: Array.isArray(d.readBy)
            ? d.readBy.filter((x): x is string => typeof x === 'string')
            : [],
          reaction: typeof d.reaction === 'string' ? d.reaction : '',
          createdAtMs: timestampToMs(d.createdAt),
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

export async function sendDirectMessage(params: {
  roomId: string;
  uid: string;
  senderName: string;
  text: string;
}): Promise<void> {
  const cleanText = params.text.trim().slice(0, VALIDATION_LIMITS.MAX_MESSAGE_LENGTH);
  if (!cleanText) return;

  const safeName = params.senderName.trim().slice(0, VALIDATION_LIMITS.MAX_NAME_LENGTH) || 'You';
  const msgPath = `directRooms/${params.roomId}/messages`;
  const roomPath = `directRooms/${params.roomId}`;

  try {
    const newMsgRef = doc(collection(db, 'directRooms', params.roomId, 'messages'));
    await commitOfflineSafe(
      setDoc(newMsgRef, {
        roomId: params.roomId,
        senderId: params.uid,
        senderName: safeName,
        text: cleanText,
        readBy: [params.uid],
        reaction: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, msgPath);
  }

  try {
    await commitOfflineSafe(
      updateDoc(doc(db, 'directRooms', params.roomId), {
        lastMessageText: cleanText.slice(0, 180),
        lastMessageSenderId: params.uid,
        lastMessageAtMs: Date.now(),
        typingUserId: '',
        typingUpdatedAtMs: 0,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, roomPath);
  }
}

export async function markDirectMessageRead(params: {
  roomId: string;
  messageId: string;
  existingReadBy: string[];
  uid: string;
}): Promise<void> {
  if (params.existingReadBy.includes(params.uid) || params.existingReadBy.length >= 10) return;
  const path = `directRooms/${params.roomId}/messages/${params.messageId}`;
  try {
    await commitOfflineSafe(
      updateDoc(doc(db, 'directRooms', params.roomId, 'messages', params.messageId), {
        readBy: [...params.existingReadBy, params.uid],
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setDirectRoomTyping(params: {
  roomId: string;
  uid: string;
  isTyping: boolean;
}): Promise<void> {
  if (isBrowserOffline()) return;
  try {
    await updateDoc(doc(db, 'directRooms', params.roomId), {
      typingUserId: params.isTyping ? params.uid : '',
      typingUpdatedAtMs: params.isTyping ? Date.now() : 0,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-critical live indicator update
  }
}

export async function reactToDirectMessage(params: {
  roomId: string;
  messageId: string;
  reaction: string;
}): Promise<void> {
  const path = `directRooms/${params.roomId}/messages/${params.messageId}`;
  try {
    await commitOfflineSafe(
      updateDoc(doc(db, 'directRooms', params.roomId, 'messages', params.messageId), {
        reaction: params.reaction.slice(0, 8),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDirectMessage(roomId: string, messageId: string): Promise<void> {
  const path = `directRooms/${roomId}/messages/${messageId}`;
  try {
    await commitOfflineSafe(deleteDoc(doc(db, 'directRooms', roomId, 'messages', messageId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function toggleDirectRoomJoinable(
  roomId: string,
  isJoinable: boolean,
): Promise<void> {
  const path = `directRooms/${roomId}`;
  try {
    await commitOfflineSafe(
      updateDoc(doc(db, 'directRooms', roomId), {
        isJoinable,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveOrDeleteDirectRoom(room: DirectRoom, uid: string): Promise<void> {
  const path = `directRooms/${room.roomId}`;
  const roomRef = doc(db, 'directRooms', room.roomId);

  if (room.participantIds.length <= 1) {
    try {
      await deleteDoc(roomRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
    return;
  }

  const nextIds = room.participantIds.filter((id) => id !== uid);
  const nextNames = { ...room.participantNames };
  delete nextNames[uid];
  try {
    await updateDoc(roomRef, {
      participantIds: nextIds,
      participantNames: nextNames,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
