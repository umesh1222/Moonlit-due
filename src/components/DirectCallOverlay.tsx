import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
} from 'lucide-react';
import {
  RELATIONSHIP_MODES,
  type CallType,
  type DirectCall,
  type DirectRoom,
  type RelationshipMode,
} from '../types';
import {
  WEBRTC_ICE_CONFIG,
  addDirectCallCandidate,
  answerDirectCall,
  createDirectCallOffer,
  declineDirectCall,
  endDirectCall,
  generateCallId,
  subscribeDirectCallCandidates,
} from '../lib/directCall';

interface DirectCallOverlayProps {
  uid: string;
  userName: string;
  room: DirectRoom;
  relationshipMode: RelationshipMode;
  incomingOrActiveCall: DirectCall | null;
  outgoingRequest: { callType: CallType; nonce: number } | null;
  onClearOutgoingRequest: () => void;
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function DirectCallOverlay({
  uid,
  userName,
  room,
  relationshipMode,
  incomingOrActiveCall,
  outgoingRequest,
  onClearOutgoingRequest,
}: DirectCallOverlayProps) {
  const [inCallSessionId, setInCallSessionId] = useState<string | null>(null);
  const [activeCallType, setActiveCallType] = useState<CallType>('audio');
  const [callStateLabel, setCallStateLabel] = useState<string>('Calling...');
  const [isMuted, setIsMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [callError, setCallError] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const candidatesUnsubRef = useRef<(() => void) | null>(null);
  const appliedCandidateIdsRef = useRef<Set<string>>(new Set());
  const pendingCandidatesRef = useRef<Array<{ id: string; init: RTCIceCandidateInit }>>([]);
  const remoteAnswerAppliedRef = useRef<boolean>(false);
  const hasObservedCallDocRef = useRef<boolean>(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeCallIdRef = useRef<string | null>(null);

  const theme = RELATIONSHIP_MODES[relationshipMode];

  const peerName = (() => {
    const others = Object.entries(room.participantNames)
      .filter(([id]) => id !== uid)
      .map(([, name]) => name)
      .filter(Boolean);
    return others[0] || room.roomName;
  })();

  const cleanupPeerConnection = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (candidatesUnsubRef.current) {
      candidatesUnsubRef.current();
      candidatesUnsubRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      try {
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    appliedCandidateIdsRef.current.clear();
    pendingCandidatesRef.current = [];
    remoteAnswerAppliedRef.current = false;
    hasObservedCallDocRef.current = false;
    activeCallIdRef.current = null;
    setInCallSessionId(null);
    setHasRemoteVideo(false);
    setElapsedSeconds(0);
    setIsMuted(false);
    setCameraOn(false);
  }, []);

  useEffect(() => {
    return () => {
      cleanupPeerConnection();
    };
  }, [cleanupPeerConnection, room.roomId]);

  // Attach local & remote media streams to video/audio elements whenever rendered
  const attachStreamsToMediaElements = useCallback(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
      void localVideoRef.current.play().catch(() => {});
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
      void remoteVideoRef.current.play().catch(() => {});
    }
    if (remoteAudioRef.current && remoteStreamRef.current) {
      remoteAudioRef.current.srcObject = remoteStreamRef.current;
      void remoteAudioRef.current.play().catch(() => {});
    }
  }, []);

  useEffect(() => {
    attachStreamsToMediaElements();
  }, [inCallSessionId, cameraOn, hasRemoteVideo, attachStreamsToMediaElements]);

  const flushPendingCandidates = useCallback(async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription) return;
    const queued = [...pendingCandidatesRef.current];
    pendingCandidatesRef.current = [];
    for (const item of queued) {
      if (appliedCandidateIdsRef.current.has(item.id)) continue;
      appliedCandidateIdsRef.current.add(item.id);
      try {
        await pc.addIceCandidate(new RTCIceCandidate(item.init));
      } catch {
        // Ignore stale or duplicate candidate
      }
    }
  }, []);

  const setupPeerConnection = useCallback(
    async (callId: string, callType: CallType): Promise<{ pc: RTCPeerConnection; effectiveCallType: CallType }> => {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        throw new Error('Your browser does not support voice/video calls here. Open in Chrome or Safari over HTTPS.');
      }

      let stream: MediaStream;
      let effectiveCallType: CallType = callType;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video:
            callType === 'video'
              ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
              : false,
        });
      } catch (mediaErr) {
        if (
          callType === 'video' &&
          mediaErr instanceof DOMException &&
          (mediaErr.name === 'NotFoundError' ||
            mediaErr.name === 'OverconstrainedError' ||
            mediaErr.name === 'NotReadableError')
        ) {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
          effectiveCallType = 'audio';
          setActiveCallType('audio');
          setCallError('No camera available — switched to a voice call.');
        } else {
          throw mediaErr;
        }
      }

      localStreamRef.current = stream;
      setCameraOn(effectiveCallType === 'video');
      setIsMuted(false);

      const pc = new RTCPeerConnection(WEBRTC_ICE_CONFIG);
      pcRef.current = pc;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
        const incomingTracks =
          event.streams && event.streams[0]
            ? event.streams[0].getTracks()
            : event.track
              ? [event.track]
              : [];

        for (const track of incomingTracks) {
          const alreadyHas = remoteStream.getTracks().some((t) => t.id === track.id);
          if (!alreadyHas) {
            remoteStream.addTrack(track);
          }
          if (track.kind === 'video') {
            setHasRemoteVideo(true);
          }
        }
        attachStreamsToMediaElements();
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void addDirectCallCandidate({
            roomId: room.roomId,
            callId,
            senderId: uid,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === 'connected') {
          setCallStateLabel('Connected');
          attachStreamsToMediaElements();
          if (!timerRef.current) {
            timerRef.current = setInterval(() => {
              setElapsedSeconds((s) => s + 1);
            }, 1000);
          }
        } else if (state === 'connecting') {
          setCallStateLabel('Connecting audio...');
        } else if (state === 'disconnected' || state === 'failed') {
          setCallStateLabel('Reconnecting...');
        }
      };

      // Listen for remote peer's ICE candidates and queue them safely until remoteDescription is set
      candidatesUnsubRef.current = subscribeDirectCallCandidates(
        room.roomId,
        callId,
        (candidates) => {
          for (const item of candidates) {
            if (item.senderId === uid || appliedCandidateIdsRef.current.has(item.id)) continue;
            const candidateInit: RTCIceCandidateInit = {
              candidate: item.candidate,
              sdpMid: item.sdpMid || null,
              sdpMLineIndex: item.sdpMLineIndex,
            };
            if (!pc.remoteDescription) {
              const alreadyQueued = pendingCandidatesRef.current.some((p) => p.id === item.id);
              if (!alreadyQueued) {
                pendingCandidatesRef.current.push({ id: item.id, init: candidateInit });
              }
              continue;
            }
            appliedCandidateIdsRef.current.add(item.id);
            void pc.addIceCandidate(new RTCIceCandidate(candidateInit)).catch(() => {});
          }
        },
      );

      attachStreamsToMediaElements();
      return { pc, effectiveCallType };
    },
    [room.roomId, uid, attachStreamsToMediaElements],
  );

  // Start an outgoing call when user taps Voice or Video icon in PeopleMessenger
  useEffect(() => {
    if (!outgoingRequest) return;
    const { callType } = outgoingRequest;
    onClearOutgoingRequest();

    void (async () => {
      setCallError(null);
      cleanupPeerConnection();

      const callId = generateCallId();
      activeCallIdRef.current = callId;
      hasObservedCallDocRef.current = false;
      setInCallSessionId(callId);
      setActiveCallType(callType);
      setCallStateLabel('Ringing...');

      try {
        const { pc, effectiveCallType } = await setupPeerConnection(callId, callType);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        await createDirectCallOffer({
          roomId: room.roomId,
          callId,
          callerId: uid,
          callerName: userName,
          callType: effectiveCallType,
          offerSdp: offer.sdp ?? '',
        });
      } catch (err) {
        cleanupPeerConnection();
        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          setCallError('Allow microphone/camera access in your browser to place a call.');
        } else if (err instanceof DOMException && err.name === 'NotFoundError') {
          setCallError('No microphone was detected on this device.');
        } else {
          setCallError(err instanceof Error ? err.message : 'Unable to start call.');
        }
      }
    })();
  }, [outgoingRequest, onClearOutgoingRequest, cleanupPeerConnection, setupPeerConnection, room.roomId, uid, userName]);

  // Apply remote SDP answer once callee accepts, or hang up ONLY if an observed call ends remotely
  useEffect(() => {
    if (!inCallSessionId) return;

    if (incomingOrActiveCall && incomingOrActiveCall.callId === inCallSessionId) {
      hasObservedCallDocRef.current = true;
    }

    // Only auto-close after Firestore has emitted this call doc at least once and then removed it
    if (!incomingOrActiveCall) {
      if (hasObservedCallDocRef.current) {
        cleanupPeerConnection();
      }
      return;
    }

    if (
      incomingOrActiveCall.callId === inCallSessionId &&
      incomingOrActiveCall.callerId === uid &&
      incomingOrActiveCall.status === 'connected' &&
      incomingOrActiveCall.answerSdp &&
      !remoteAnswerAppliedRef.current &&
      pcRef.current
    ) {
      remoteAnswerAppliedRef.current = true;
      setCallStateLabel('Connecting audio...');
      const pc = pcRef.current;
      void pc
        .setRemoteDescription(
          new RTCSessionDescription({
            type: 'answer',
            sdp: incomingOrActiveCall.answerSdp,
          }),
        )
        .then(() => flushPendingCandidates(pc))
        .catch(() => {});
    }
  }, [incomingOrActiveCall, inCallSessionId, uid, cleanupPeerConnection, flushPendingCandidates]);

  const handleAcceptIncoming = async (call: DirectCall) => {
    setCallError(null);
    cleanupPeerConnection();
    activeCallIdRef.current = call.callId;
    hasObservedCallDocRef.current = true;
    setInCallSessionId(call.callId);
    setActiveCallType(call.callType);
    setCallStateLabel('Connecting...');

    try {
      const { pc } = await setupPeerConnection(call.callId, call.callType);
      await pc.setRemoteDescription(
        new RTCSessionDescription({
          type: 'offer',
          sdp: call.offerSdp,
        }),
      );
      await flushPendingCandidates(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await answerDirectCall({
        roomId: room.roomId,
        callId: call.callId,
        calleeId: uid,
        calleeName: userName,
        answerSdp: answer.sdp ?? '',
      });
    } catch (err) {
      cleanupPeerConnection();
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setCallError('Allow microphone/camera permissions to answer this call.');
      } else if (err instanceof DOMException && err.name === 'NotFoundError') {
        setCallError('No microphone was detected on this device.');
      } else {
        setCallError(err instanceof Error ? err.message : 'Unable to answer call.');
      }
    }
  };

  const handleDeclineIncoming = async (call: DirectCall) => {
    await declineDirectCall(room.roomId, call.callId);
  };

  const handleHangUp = async () => {
    const callId = activeCallIdRef.current;
    cleanupPeerConnection();
    if (callId) {
      await endDirectCall(room.roomId, callId);
    }
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
  };

  const handleToggleCamera = () => {
    if (!localStreamRef.current) return;
    const videoTracks = localStreamRef.current.getVideoTracks();
    if (videoTracks.length === 0) return;
    const next = !cameraOn;
    videoTracks.forEach((t) => {
      t.enabled = next;
    });
    setCameraOn(next);
  };

  const showIncomingBanner =
    !inCallSessionId &&
    incomingOrActiveCall &&
    incomingOrActiveCall.status === 'ringing' &&
    incomingOrActiveCall.callerId !== uid;

  return (
    <>
      {/* Hidden audio element ensures audio plays reliably even in audio-only calls */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Error Toast */}
      {callError && !inCallSessionId && (
        <div className="mx-3.5 mt-2 rounded-xl bg-rose-500/15 border border-rose-400/25 px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-rose-200 shrink-0">
          <span>{callError}</span>
          <button
            type="button"
            onClick={() => setCallError(null)}
            className="text-rose-200/80 hover:text-white cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Incoming Call Ring Banner */}
      <AnimatePresence>
        {showIncomingBanner && incomingOrActiveCall && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="mx-3.5 mt-3 rounded-2xl glass-surface-strong border border-white/15 p-3.5 flex items-center justify-between gap-3 shrink-0 shadow-xl"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 animate-pulse"
                style={{ background: theme.userBubbleGradient }}
              >
                {incomingOrActiveCall.callType === 'video' ? (
                  <Video className="w-4 h-4 text-white" />
                ) : (
                  <Phone className="w-4 h-4 text-white" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F5F3F7] truncate">
                  {incomingOrActiveCall.callerName}
                </p>
                <p className="text-xs text-[#9A94A6]">
                  Incoming {incomingOrActiveCall.callType} call...
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleDeclineIncoming(incomingOrActiveCall)}
                className="min-w-[40px] min-h-[40px] rounded-full bg-rose-600/90 hover:bg-rose-500 text-white flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Decline call"
                title="Decline"
              >
                <PhoneOff className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void handleAcceptIncoming(incomingOrActiveCall)}
                className="min-w-[40px] min-h-[40px] rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Accept call"
                title="Accept"
              >
                {incomingOrActiveCall.callType === 'video' ? (
                  <Video className="w-4 h-4" />
                ) : (
                  <Phone className="w-4 h-4" />
                )}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active Full-Screen Peer-to-Peer Call Overlay */}
      <AnimatePresence>
        {inCallSessionId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#0B0910]/96 backdrop-blur-2xl flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Direct peer call"
          >
            <div className="relative w-full max-w-[440px] h-[min(780px,92dvh)] rounded-[32px] bg-[#13101B] border border-white/[0.1] overflow-hidden flex flex-col shadow-2xl">
              {/* Remote Video or Voice Stage */}
              <div className="relative flex-1 bg-black/50 flex flex-col items-center justify-center overflow-hidden">
                {activeCallType === 'video' && (
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                      hasRemoteVideo ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                )}

                {(!hasRemoteVideo || activeCallType === 'audio') && (
                  <div className="relative z-10 flex flex-col items-center text-center px-6 space-y-4">
                    <div
                      className="w-24 h-24 rounded-full flex items-center justify-center text-3xl font-semibold text-[#F5F3F7]"
                      style={{
                        background: theme.userBubbleGradient,
                        boxShadow: `0 0 0 3px ${theme.ringColor}`,
                      }}
                    >
                      {(peerName[0] || 'F').toUpperCase()}
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-xl font-semibold text-[#F5F3F7]">{peerName}</h2>
                      <p className="text-xs text-[#9A94A6] tabular-nums">
                        {elapsedSeconds > 0
                          ? `${callStateLabel} · ${formatDuration(elapsedSeconds)}`
                          : callStateLabel}
                      </p>
                    </div>
                  </div>
                )}

                {/* Top gradient scrim when remote video is visible */}
                {hasRemoteVideo && activeCallType === 'video' && (
                  <div className="absolute top-0 inset-x-0 bg-gradient-to-b from-black/75 to-transparent p-5 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-white">{peerName}</p>
                      <p className="text-xs text-white/80 tabular-nums">
                        {elapsedSeconds > 0 ? formatDuration(elapsedSeconds) : callStateLabel}
                      </p>
                    </div>
                  </div>
                )}

                {/* Local Self Camera PiP */}
                {activeCallType === 'video' && cameraOn && (
                  <div className="absolute bottom-4 right-4 w-[108px] h-[148px] rounded-2xl overflow-hidden border border-white/20 bg-black shadow-xl z-20">
                    <video
                      ref={localVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover scale-x-[-1]"
                    />
                  </div>
                )}
              </div>

              {/* Bottom Controls */}
              <div className="px-6 py-5 bg-[#120F1A]/95 border-t border-white/[0.07] flex items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className={`min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    isMuted
                      ? 'bg-amber-500/25 border border-amber-400/40 text-amber-200'
                      : 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-[#F5F3F7]'
                  }`}
                  aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                >
                  {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>

                {activeCallType === 'video' && (
                  <button
                    type="button"
                    onClick={handleToggleCamera}
                    className={`min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      cameraOn
                        ? 'bg-white/[0.14] border border-white/25 text-[#F5F3F7]'
                        : 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-[#9A94A6]'
                    }`}
                    aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
                  >
                    {cameraOn ? <Camera className="w-5 h-5" /> : <CameraOff className="w-5 h-5" />}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleHangUp()}
                  className="min-w-[56px] min-h-[52px] px-5 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center transition-colors cursor-pointer shadow-lg"
                  aria-label="End call"
                >
                  <PhoneOff className="w-5 h-5" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
