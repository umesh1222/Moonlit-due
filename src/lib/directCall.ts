import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  VALIDATION_LIMITS,
  type CallType,
  type DirectCall,
  type DirectCallCandidate,
  type DirectCallStatus,
} from '../types';

export const WEBRTC_ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 4,
};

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

export function generateCallId(): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `call_${Date.now()}_${randomPart}`;
}

export function subscribeActiveDirectCall(
  roomId: string,
  onData: (activeCall: DirectCall | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = `directRooms/${roomId}/calls`;
  const q = query(collection(db, 'directRooms', roomId, 'calls'), where('roomId', '==', roomId));
  return onSnapshot(
    q,
    (snapshot) => {
      const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
      const activeCalls: DirectCall[] = snapshot.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            roomId: String(d.roomId ?? roomId),
            callId: String(d.callId ?? docSnap.id),
            callerId: String(d.callerId ?? ''),
            callerName: String(d.callerName ?? 'Friend'),
            calleeId: String(d.calleeId ?? ''),
            calleeName: String(d.calleeName ?? ''),
            callType: (d.callType === 'video' ? 'video' : 'audio') as CallType,
            status: (d.status as DirectCallStatus) ?? 'ended',
            offerSdp: String(d.offerSdp ?? ''),
            answerSdp: String(d.answerSdp ?? ''),
            createdAtMs: timestampToMs(d.createdAt),
            updatedAtMs: timestampToMs(d.updatedAt),
          };
        })
        .filter(
          (call) =>
            (call.status === 'ringing' || call.status === 'connected') &&
            call.createdAtMs >= twoHoursAgo,
        );

      activeCalls.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(activeCalls[0] ?? null);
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

export async function createDirectCallOffer(params: {
  roomId: string;
  callId: string;
  callerId: string;
  callerName: string;
  callType: CallType;
  offerSdp: string;
}): Promise<void> {
  const path = `directRooms/${params.roomId}/calls/${params.callId}`;
  const safeName = params.callerName.trim().slice(0, VALIDATION_LIMITS.MAX_NAME_LENGTH) || 'You';
  try {
    await setDoc(doc(db, 'directRooms', params.roomId, 'calls', params.callId), {
      roomId: params.roomId,
      callId: params.callId,
      callerId: params.callerId,
      callerName: safeName,
      calleeId: '',
      calleeName: '',
      callType: params.callType,
      status: 'ringing',
      offerSdp: params.offerSdp.slice(0, 32000),
      answerSdp: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function answerDirectCall(params: {
  roomId: string;
  callId: string;
  calleeId: string;
  calleeName: string;
  answerSdp: string;
}): Promise<void> {
  const path = `directRooms/${params.roomId}/calls/${params.callId}`;
  const safeName = params.calleeName.trim().slice(0, VALIDATION_LIMITS.MAX_NAME_LENGTH) || 'Friend';
  try {
    await updateDoc(doc(db, 'directRooms', params.roomId, 'calls', params.callId), {
      status: 'connected',
      calleeId: params.calleeId,
      calleeName: safeName,
      answerSdp: params.answerSdp.slice(0, 32000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function declineDirectCall(roomId: string, callId: string): Promise<void> {
  const path = `directRooms/${roomId}/calls/${callId}`;
  try {
    await updateDoc(doc(db, 'directRooms', roomId, 'calls', callId), {
      status: 'declined',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Call may already be ended
  }
}

export async function endDirectCall(roomId: string, callId: string): Promise<void> {
  const path = `directRooms/${roomId}/calls/${callId}`;
  try {
    await updateDoc(doc(db, 'directRooms', roomId, 'calls', callId), {
      status: 'ended',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Call may already be ended
  }
}

export async function addDirectCallCandidate(params: {
  roomId: string;
  callId: string;
  senderId: string;
  candidate: RTCIceCandidateInit;
}): Promise<void> {
  if (!params.candidate.candidate) return;
  const path = `directRooms/${params.roomId}/calls/${params.callId}/candidates`;
  try {
    await addDoc(collection(db, 'directRooms', params.roomId, 'calls', params.callId, 'candidates'), {
      roomId: params.roomId,
      callId: params.callId,
      senderId: params.senderId,
      candidate: params.candidate.candidate.slice(0, 2000),
      sdpMid: (params.candidate.sdpMid ?? '').slice(0, 64),
      sdpMLineIndex:
        typeof params.candidate.sdpMLineIndex === 'number' &&
        params.candidate.sdpMLineIndex >= 0 &&
        params.candidate.sdpMLineIndex <= 32
          ? Math.floor(params.candidate.sdpMLineIndex)
          : 0,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Ignore late ICE candidates after call close
  }
}

export function subscribeDirectCallCandidates(
  roomId: string,
  callId: string,
  onData: (candidates: DirectCallCandidate[]) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'directRooms', roomId, 'calls', callId, 'candidates'),
    where('roomId', '==', roomId),
    where('callId', '==', callId),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: DirectCallCandidate[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          roomId: String(d.roomId ?? roomId),
          callId: String(d.callId ?? callId),
          senderId: String(d.senderId ?? ''),
          candidate: String(d.candidate ?? ''),
          sdpMid: String(d.sdpMid ?? ''),
          sdpMLineIndex: typeof d.sdpMLineIndex === 'number' ? d.sdpMLineIndex : 0,
          createdAtMs: timestampToMs(d.createdAt),
        };
      });
      onData(list);
    },
    () => {
      // Ignore permission/cleanup noise when a call ends
    },
  );
}
