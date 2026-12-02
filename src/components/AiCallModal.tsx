import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  CameraOff,
  Captions,
  Compass,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  UserRound,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import {
  CHAT_LANGUAGES,
  RELATIONSHIP_MODES,
  type CallType,
  type CompanionGender,
  type ConversationInsights,
  type UserMemory,
  type UserProfile,
} from '../types';
import { fetchConversationInsights } from '../lib/api';
import { getClientTimeContext } from '../lib/timeContext';
import { CompanionAvatar } from './CompanionAvatar';

interface AiCallModalProps {
  open: boolean;
  initialCallType: CallType;
  profile: UserProfile;
  memories: UserMemory[];
  onUpdateGender: (gender: CompanionGender) => Promise<void>;
  onClose: () => void;
}

interface TranscriptLine {
  id: string;
  sender: 'user' | 'companion';
  text: string;
}

function downsampleTo16kHz(inputData: Float32Array, inputSampleRate: number): Float32Array {
  const targetSampleRate = 16000;
  if (inputSampleRate === targetSampleRate) {
    return inputData;
  }
  const ratio = inputSampleRate / targetSampleRate;
  const newLength = Math.max(1, Math.round(inputData.length / ratio));
  const result = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const s0 = inputData[idx] ?? 0;
    const s1 = inputData[Math.min(idx + 1, inputData.length - 1)] ?? s0;
    result[i] = s0 + (s1 - s0) * frac;
  }
  return result;
}

function float32ToPcm16Base64(float32: Float32Array, inputSampleRate = 16000): string {
  const resampled = downsampleTo16kHz(float32, inputSampleRate);
  const int16 = new Int16Array(resampled.length);
  for (let i = 0; i < resampled.length; i++) {
    const s = Math.max(-1, Math.min(1, resampled[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToPcm16Float32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function AiCallModal({
  open,
  initialCallType,
  profile,
  memories,
  onUpdateGender,
  onClose,
}: AiCallModalProps) {
  const [phase, setPhase] = useState<'setup' | 'connecting' | 'live' | 'ended'>('setup');
  const [callType, setCallType] = useState<CallType>(initialCallType);
  const [selectedGender, setSelectedGender] = useState<CompanionGender>(
    profile.companionGender ?? 'female',
  );
  const [isMuted, setIsMuted] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(initialCallType === 'video');
  const [showCaptions, setShowCaptions] = useState(true);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptLine[]>([]);
  const [streamVersion, setStreamVersion] = useState(0);

  // Post-call optional confidence reflection
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [callInsights, setCallInsights] = useState<ConversationInsights | null>(null);

  // Refs used inside audio/video/WebSocket callbacks to prevent stale closures
  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isMutedRef = useRef(false);
  const cameraEnabledRef = useRef(initialCallType === 'video');
  const speakingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phaseRef = useRef<'setup' | 'connecting' | 'live' | 'ended'>('setup');
  phaseRef.current = phase;

  const theme = RELATIONSHIP_MODES[profile.relationshipMode];

  // Reset setup state when modal opens
  useEffect(() => {
    if (open) {
      setPhase('setup');
      setCallType(initialCallType);
      setCameraEnabled(initialCallType === 'video');
      cameraEnabledRef.current = initialCallType === 'video';
      setSelectedGender(profile.companionGender ?? 'female');
      setIsMuted(false);
      isMutedRef.current = false;
      setElapsedSeconds(0);
      setErrorMessage(null);
      setTranscripts([]);
      setCallInsights(null);
      setFeedbackError(null);
      setAgentSpeaking(false);
    }
  }, [open, initialCallType, profile.companionGender]);

  const stopPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (outputAudioCtxRef.current) {
      nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
    }
    setAgentSpeaking(false);
  }, []);

  const cleanupCallResources = useCallback(() => {
    if (frameIntervalRef.current) {
      clearInterval(frameIntervalRef.current);
      frameIntervalRef.current = null;
    }
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (speakingTimeoutRef.current) {
      clearTimeout(speakingTimeoutRef.current);
      speakingTimeoutRef.current = null;
    }

    stopPlaybackQueue();

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }

    if (outputAudioCtxRef.current) {
      void outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'end' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setMicLevel(0);
    setAgentSpeaking(false);
  }, [stopPlaybackQueue]);

  useEffect(() => {
    if (!open) {
      cleanupCallResources();
    }
    return () => {
      cleanupCallResources();
    };
  }, [open, cleanupCallResources]);

  // Attach local video preview whenever video element mounts or stream changes
  useEffect(() => {
    const videoEl = videoElRef.current;
    if (videoEl && mediaStreamRef.current && cameraEnabled && (phase === 'live' || phase === 'connecting')) {
      if (videoEl.srcObject !== mediaStreamRef.current) {
        videoEl.srcObject = mediaStreamRef.current;
      }
      void videoEl.play().catch(() => {});
    }
  }, [phase, cameraEnabled, streamVersion]);

  const schedulePcmPlayback = useCallback((base64Audio: string) => {
    const ctx = outputAudioCtxRef.current;
    if (!ctx) return;

    const samples = base64ToPcm16Float32(base64Audio);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    setAgentSpeaking(true);

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        if (speakingTimeoutRef.current) clearTimeout(speakingTimeoutRef.current);
        speakingTimeoutRef.current = setTimeout(() => {
          if (activeSourcesRef.current.size === 0) {
            setAgentSpeaking(false);
          }
        }, 250);
      }
    };
  }, []);

  const appendTranscript = useCallback((sender: 'user' | 'companion', text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.sender === sender && last.text.length < 240) {
        const joined = `${last.text}${last.text.endsWith(' ') || clean.startsWith(' ') ? '' : ' '}${clean}`;
        return [...prev.slice(0, -1), { ...last, text: joined }];
      }
      return [...prev.slice(-24), { id: `${Date.now()}_${Math.random()}`, sender, text: clean }];
    });
  }, []);

  const startLiveCall = async () => {
    setErrorMessage(null);
    setPhase('connecting');
    setElapsedSeconds(0);
    setTranscripts([]);

    // Persist chosen companion gender if changed
    if (selectedGender !== (profile.companionGender ?? 'female')) {
      void onUpdateGender(selectedGender).catch(() => {});
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setErrorMessage('Your browser does not support microphone/camera calls here. Try opening the app in Chrome or Safari over HTTPS.');
      setPhase('setup');
      return;
    }

    try {
      const wantsVideo = callType === 'video';
      let stream: MediaStream;
      let activeVideo = wantsVideo;

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: wantsVideo
            ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
            : false,
        });
      } catch (mediaErr) {
        // If camera is unavailable/busy during a video call, gracefully fall back to audio-only
        if (
          wantsVideo &&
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
          activeVideo = false;
          setCallType('audio');
          setErrorMessage('Camera was unavailable, so we connected as a voice call instead.');
        } else {
          throw mediaErr;
        }
      }

      mediaStreamRef.current = stream;
      setCameraEnabled(activeVideo);
      cameraEnabledRef.current = activeVideo;
      setStreamVersion((v) => v + 1);

      // Create input & output AudioContexts inside user click gesture so autoplay never blocks
      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      await inputCtx.resume();
      await outputCtx.resume();
      inputAudioCtxRef.current = inputCtx;
      outputAudioCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProtocol}//${window.location.host}/ws/ai-call`);
      wsRef.current = ws;

      let receivedError = false;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            userName: profile.userName,
            companionName: profile.companionName,
            companionGender: selectedGender,
            relationshipMode: profile.relationshipMode,
            personalityFlavor: profile.personalityFlavor,
            chatLanguage: profile.chatLanguage ?? 'auto',
            callType: activeVideo ? 'video' : 'audio',
            clientTime: getClientTimeContext(),
            memories: memories.map((m) => ({ content: m.content, category: m.category })),
          }),
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        if (msg.type === 'ready') {
          setPhase('live');
          setStreamVersion((v) => v + 1);
          if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
          timerIntervalRef.current = setInterval(() => {
            setElapsedSeconds((s) => s + 1);
          }, 1000);

          // Start mic audio streaming (automatically resamples to 16kHz if device runs at 44.1/48kHz)
          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;
          source.connect(processor);
          // Non-zero tiny gain prevents browsers from optimizing out onaudioprocess while staying silent
          const silentGain = inputCtx.createGain();
          silentGain.gain.value = 0.00001;
          processor.connect(silentGain);
          silentGain.connect(inputCtx.destination);

          processor.onaudioprocess = (audioEvent) => {
            if (isMutedRef.current || ws.readyState !== WebSocket.OPEN) {
              setMicLevel(0);
              return;
            }
            const channelData = audioEvent.inputBuffer.getChannelData(0);
            let sumSq = 0;
            for (let i = 0; i < channelData.length; i += 8) {
              sumSq += channelData[i] * channelData[i];
            }
            const rms = Math.sqrt(sumSq / (channelData.length / 8));
            setMicLevel(Math.min(1, rms * 6));

            const base64 = float32ToPcm16Base64(channelData, inputCtx.sampleRate);
            ws.send(JSON.stringify({ type: 'audio', data: base64 }));
          };

          // Stream JPEG video frames at 1 FPS when camera is active
          if (frameIntervalRef.current) clearInterval(frameIntervalRef.current);
          frameIntervalRef.current = setInterval(() => {
            if (!cameraEnabledRef.current || ws.readyState !== WebSocket.OPEN) return;
            const videoEl = videoElRef.current;
            if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth === 0) return;

            if (!canvasRef.current) {
              canvasRef.current = document.createElement('canvas');
            }
            const canvas = canvasRef.current;
            canvas.width = 384;
            canvas.height = 288;
            const ctx2d = canvas.getContext('2d');
            if (!ctx2d) return;
            ctx2d.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
            const base64Jpeg = dataUrl.split(',')[1];
            if (base64Jpeg) {
              ws.send(JSON.stringify({ type: 'video', data: base64Jpeg }));
            }
          }, 1000);
          return;
        }

        if (msg.type === 'audio' && typeof msg.data === 'string') {
          if (outputCtx.state === 'suspended') {
            void outputCtx.resume().catch(() => {});
          }
          schedulePcmPlayback(msg.data);
          return;
        }

        if (msg.type === 'interrupted') {
          stopPlaybackQueue();
          return;
        }

        if (msg.type === 'inputTranscript' && typeof msg.text === 'string') {
          appendTranscript('user', msg.text);
          return;
        }

        if (msg.type === 'outputTranscript' && typeof msg.text === 'string') {
          appendTranscript('companion', msg.text);
          return;
        }

        if (msg.type === 'error' && typeof msg.message === 'string') {
          receivedError = true;
          setErrorMessage(msg.message);
          cleanupCallResources();
          setPhase('setup');
          return;
        }

        if (msg.type === 'closed') {
          const wasLive = phaseRef.current === 'live';
          cleanupCallResources();
          if (wasLive) {
            setPhase('ended');
          } else if (!receivedError) {
            setErrorMessage('Live voice session closed before connecting. Tap Start to try again.');
            setPhase('setup');
          }
        }
      };

      ws.onerror = () => {
        receivedError = true;
        setErrorMessage('Could not connect to live call server. Please try again.');
        cleanupCallResources();
        setPhase('setup');
      };

      ws.onclose = () => {
        if (phaseRef.current === 'connecting' && !receivedError) {
          setErrorMessage('Live call connection closed before starting. Please try again.');
          cleanupCallResources();
          setPhase('setup');
        }
      };
    } catch (err) {
      cleanupCallResources();
      setPhase('setup');
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setErrorMessage(
          'Microphone or camera permission was blocked. Please allow access in your browser to start the call.',
        );
      } else if (err instanceof DOMException && err.name === 'NotFoundError') {
        setErrorMessage('No microphone was found on this device. Connect a mic and try again.');
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to access microphone/camera right now.',
        );
      }
    }
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    isMutedRef.current = next;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
  };

  const handleToggleCamera = async () => {
    if (!mediaStreamRef.current) return;
    const existingVideoTracks = mediaStreamRef.current.getVideoTracks();

    if (cameraEnabled) {
      existingVideoTracks.forEach((t) => {
        t.enabled = false;
      });
      setCameraEnabled(false);
      cameraEnabledRef.current = false;
      return;
    }

    if (existingVideoTracks.length > 0) {
      existingVideoTracks.forEach((t) => {
        t.enabled = true;
      });
      setCameraEnabled(true);
      cameraEnabledRef.current = true;
      setCallType('video');
      return;
    }

    // Upgraded from audio-only call to video call mid-call
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      });
      const videoTrack = camStream.getVideoTracks()[0];
      if (videoTrack) {
        mediaStreamRef.current.addTrack(videoTrack);
        setCallType('video');
        setCameraEnabled(true);
        cameraEnabledRef.current = true;
        setStreamVersion((v) => v + 1);
      }
    } catch {
      setErrorMessage('Could not turn on camera. Check camera permissions and try again.');
    }
  };

  const handleHangUp = () => {
    cleanupCallResources();
    if (elapsedSeconds >= 3 || transcripts.length > 0) {
      setPhase('ended');
    } else {
      onClose();
    }
  };

  const handleGenerateCallFeedback = async () => {
    setFeedbackLoading(true);
    setFeedbackError(null);
    try {
      const result = await fetchConversationInsights({
        userName: profile.userName,
        companionName: profile.companionName,
        relationshipMode: profile.relationshipMode,
        chatLanguage: profile.chatLanguage ?? 'auto',
        history: transcripts.map((t) => ({ sender: t.sender, text: t.text })),
      });
      setCallInsights(result);
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : 'Unable to generate call feedback right now.',
      );
    } finally {
      setFeedbackLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#09070D]/92 backdrop-blur-2xl p-4"
          role="dialog"
          aria-modal="true"
          aria-label="AI Companion Live Call"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-[440px] max-h-[92dvh] rounded-[32px] bg-[#13101A]/95 border border-white/[0.1] overflow-hidden flex flex-col shadow-2xl"
          >
            {/* Dynamic Mood Ambient Halo */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[360px] h-[240px] rounded-full blur-[76px] opacity-75 transition-all duration-700"
              style={{
                background: `radial-gradient(circle, ${theme.glowRgba} 0%, rgba(19, 16, 26, 0) 72%)`,
              }}
            />

            {/* Header */}
            <div className="relative z-10 px-5 py-4 flex items-center justify-between border-b border-white/[0.06]">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F5F3F7] truncate">
                  {callType === 'video' ? 'Live AI Video Call' : 'Live AI Voice Call'}
                </p>
                <p className="text-xs text-[#9A94A6] truncate">
                  {profile.companionName} · {theme.shortLabel} ·{' '}
                  {CHAT_LANGUAGES[profile.chatLanguage ?? 'auto'].shortLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  cleanupCallResources();
                  onClose();
                }}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-[#9A94A6] hover:text-[#F5F3F7] transition-colors cursor-pointer"
                aria-label="Close call window"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body by phase */}
            <div className="relative z-10 flex-1 overflow-y-auto chat-scroll p-5 flex flex-col">
              {phase === 'setup' && (
                <div className="flex-1 flex flex-col justify-between gap-6 py-2">
                  <div className="flex flex-col items-center text-center space-y-4">
                    <div
                      className="rounded-full p-1"
                      style={{ boxShadow: `0 0 0 2px ${theme.ringColor}` }}
                    >
                      <CompanionAvatar
                        avatarId={profile.avatarId}
                        name={profile.companionName}
                        size="lg"
                      />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-lg font-semibold text-[#F5F3F7]">
                        Talk live with {profile.companionName}
                      </h2>
                      <p className="text-xs text-[#9A94A6] leading-relaxed max-w-[310px]">
                        Practice natural, pressure-free voice or video conversations in real time—at
                        your own pace, in your language.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {/* Call mode selector */}
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-[#9A94A6]">Call format</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setCallType('audio')}
                          className="min-h-[46px] px-3.5 rounded-2xl flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer"
                          style={{
                            backgroundColor:
                              callType === 'audio' ? theme.badgeBg : 'rgba(255,255,255,0.04)',
                            color: callType === 'audio' ? theme.badgeText : '#F5F3F7',
                            border:
                              callType === 'audio'
                                ? `1px solid ${theme.badgeBorder}`
                                : '1px solid rgba(255,255,255,0.07)',
                          }}
                        >
                          <Volume2 className="w-4 h-4" />
                          <span>Voice Call</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCallType('video')}
                          className="min-h-[46px] px-3.5 rounded-2xl flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer"
                          style={{
                            backgroundColor:
                              callType === 'video' ? theme.badgeBg : 'rgba(255,255,255,0.04)',
                            color: callType === 'video' ? theme.badgeText : '#F5F3F7',
                            border:
                              callType === 'video'
                                ? `1px solid ${theme.badgeBorder}`
                                : '1px solid rgba(255,255,255,0.07)',
                          }}
                        >
                          <Video className="w-4 h-4" />
                          <span>Video Call</span>
                        </button>
                      </div>
                    </div>

                    {/* Companion voice/persona gender (Girl for boys or Boy for girls) */}
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-[#9A94A6]">
                        Who would you like to practice talking with?
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedGender('female')}
                          className="min-h-[48px] px-3.5 py-2 rounded-2xl flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer"
                          style={{
                            backgroundColor:
                              selectedGender === 'female' ? theme.badgeBg : 'rgba(255,255,255,0.04)',
                            color: selectedGender === 'female' ? theme.badgeText : '#F5F3F7',
                            border:
                              selectedGender === 'female'
                                ? `1px solid ${theme.badgeBorder}`
                                : '1px solid rgba(255,255,255,0.07)',
                          }}
                        >
                          <UserRound className="w-4 h-4" />
                          <span>Girl voice</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedGender('male')}
                          className="min-h-[48px] px-3.5 py-2 rounded-2xl flex items-center justify-center gap-2 text-xs font-medium transition-colors cursor-pointer"
                          style={{
                            backgroundColor:
                              selectedGender === 'male' ? theme.badgeBg : 'rgba(255,255,255,0.04)',
                            color: selectedGender === 'male' ? theme.badgeText : '#F5F3F7',
                            border:
                              selectedGender === 'male'
                                ? `1px solid ${theme.badgeBorder}`
                                : '1px solid rgba(255,255,255,0.07)',
                          }}
                        >
                          <UserRound className="w-4 h-4" />
                          <span>Boy voice</span>
                        </button>
                      </div>
                    </div>

                    {errorMessage && (
                      <div className="rounded-2xl bg-rose-500/10 border border-rose-400/20 px-4 py-3 text-xs text-rose-200 leading-relaxed">
                        {errorMessage}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => void startLiveCall()}
                      className="w-full min-h-[50px] rounded-2xl text-sm font-semibold text-[#F5F3F7] transition-all active:scale-[0.99] cursor-pointer"
                      style={{
                        background: theme.userBubbleGradient,
                        border: `1px solid ${theme.userBubbleBorder}`,
                      }}
                    >
                      Start {callType === 'video' ? 'Video' : 'Voice'} Call
                    </button>
                  </div>
                </div>
              )}

              {(phase === 'connecting' || phase === 'live') && (
                <div className="flex-1 flex flex-col justify-between gap-4">
                  {/* Visual Stage */}
                  <div className="relative flex-1 min-h-[260px] rounded-3xl bg-black/35 border border-white/[0.07] overflow-hidden flex flex-col items-center justify-center p-6">
                    {/* Pulsing voice presence rings */}
                    <div className="relative flex items-center justify-center">
                      <motion.div
                        animate={{
                          scale: agentSpeaking ? [1, 1.26, 1.06] : 1 + micLevel * 0.22,
                          opacity: agentSpeaking ? [0.4, 0.75, 0.35] : 0.22 + micLevel * 0.35,
                        }}
                        transition={{
                          duration: agentSpeaking ? 1.1 : 0.16,
                          repeat: agentSpeaking ? Infinity : 0,
                          ease: 'easeInOut',
                        }}
                        className="absolute w-32 h-32 rounded-full blur-xl pointer-events-none"
                        style={{ backgroundColor: theme.accentHex }}
                      />
                      <div
                        className="relative rounded-full p-1 transition-transform duration-200"
                        style={{
                          boxShadow: `0 0 0 2px ${agentSpeaking ? theme.secondaryHex : theme.ringColor}`,
                          transform: `scale(${agentSpeaking ? 1.05 : 1})`,
                        }}
                      >
                        <CompanionAvatar
                          avatarId={profile.avatarId}
                          name={profile.companionName}
                          size="lg"
                        />
                      </div>
                    </div>

                    <div className="mt-4 text-center space-y-1">
                      <p className="text-base font-semibold text-[#F5F3F7]">
                        {profile.companionName}
                      </p>
                      <p className="text-xs font-medium tabular-nums" style={{ color: theme.secondaryHex }}>
                        {phase === 'connecting'
                          ? 'Connecting live voice...'
                          : agentSpeaking
                            ? `Speaking · ${formatDuration(elapsedSeconds)}`
                            : isMuted
                              ? `Muted · ${formatDuration(elapsedSeconds)}`
                              : `Listening · ${formatDuration(elapsedSeconds)}`}
                      </p>
                    </div>

                    {/* Self-Camera PiP when camera is enabled */}
                    {cameraEnabled && (
                      <div className="absolute bottom-3 right-3 w-[108px] h-[144px] rounded-2xl overflow-hidden border border-white/20 bg-black shadow-xl">
                        <video
                          ref={videoElRef}
                          autoPlay
                          playsInline
                          muted
                          className="w-full h-full object-cover scale-x-[-1]"
                        />
                        <span className="absolute bottom-1.5 left-2 text-[10px] font-medium text-white/90 drop-shadow">
                          You
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Live Captions Stream */}
                  {showCaptions && (
                    <div className="rounded-2xl bg-white/[0.035] border border-white/[0.06] px-3.5 py-2.5 max-h-[112px] overflow-y-auto chat-scroll space-y-1.5">
                      {transcripts.length === 0 ? (
                        <p className="text-xs text-[#9A94A6] text-center py-1">
                          {phase === 'connecting'
                            ? 'Setting up private voice channel...'
                            : 'Speak naturally — live captions appear here.'}
                        </p>
                      ) : (
                        transcripts.slice(-4).map((line) => (
                          <p key={line.id} className="text-xs leading-relaxed text-[#F5F3F7]/90">
                            <span className="font-semibold text-[#9A94A6]">
                              {line.sender === 'user' ? `${profile.userName}: ` : `${profile.companionName}: `}
                            </span>
                            {line.text}
                          </p>
                        ))
                      )}
                    </div>
                  )}

                  {errorMessage && (
                    <p className="text-xs text-rose-200 bg-rose-500/10 border border-rose-400/20 rounded-xl px-3 py-2">
                      {errorMessage}
                    </p>
                  )}

                  {/* Call Controls Bar */}
                  <div className="flex items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={handleToggleMute}
                      className={`min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        isMuted
                          ? 'bg-amber-500/25 border border-amber-400/40 text-amber-200'
                          : 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-[#F5F3F7]'
                      }`}
                      aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                      title={isMuted ? 'Unmute' : 'Mute'}
                    >
                      {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleToggleCamera()}
                      className={`min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        cameraEnabled
                          ? 'bg-white/[0.16] border border-white/25 text-[#F5F3F7]'
                          : 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-[#9A94A6]'
                      }`}
                      aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
                      title={cameraEnabled ? 'Camera off' : 'Camera on'}
                    >
                      {cameraEnabled ? (
                        <Camera className="w-5 h-5" />
                      ) : (
                        <CameraOff className="w-5 h-5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowCaptions((prev) => !prev)}
                      className={`min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        showCaptions
                          ? 'bg-white/[0.14] border border-white/20 text-[#F5F3F7]'
                          : 'bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[#9A94A6]'
                      }`}
                      aria-label={showCaptions ? 'Hide captions' : 'Show captions'}
                      title="Live captions"
                    >
                      <Captions className="w-5 h-5" />
                    </button>

                    <button
                      type="button"
                      onClick={handleHangUp}
                      className="min-w-[56px] min-h-[52px] px-5 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center transition-colors cursor-pointer shadow-lg"
                      aria-label="End call"
                      title="End call"
                    >
                      <PhoneOff className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              )}

              {phase === 'ended' && (
                <div className="space-y-4 py-2">
                  <div className="text-center space-y-1.5">
                    <p className="text-base font-semibold text-[#F5F3F7]">Call ended</p>
                    <p className="text-xs text-[#9A94A6] tabular-nums">
                      Talked with {profile.companionName} for {formatDuration(elapsedSeconds)}
                    </p>
                  </div>

                  {!callInsights && (
                    <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-4 space-y-3">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-xl bg-white/[0.07] flex items-center justify-center shrink-0">
                          <Compass className="w-4 h-4" style={{ color: theme.secondaryHex }} />
                        </div>
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-[#F5F3F7]">
                            Private Call Confidence Reflection
                          </p>
                          <p className="text-xs text-[#9A94A6] leading-relaxed">
                            Want gentle, supportive feedback on how natural your conversation felt?
                          </p>
                        </div>
                      </div>

                      {feedbackError && (
                        <p className="text-xs text-rose-200">{feedbackError}</p>
                      )}

                      <button
                        type="button"
                        disabled={feedbackLoading || transcripts.filter((t) => t.sender === 'user').length < 2}
                        onClick={() => void handleGenerateCallFeedback()}
                        className="w-full min-h-[42px] rounded-xl text-xs font-medium text-[#F5F3F7] disabled:opacity-40 transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                        style={{
                          backgroundColor: theme.badgeBg,
                          border: `1px solid ${theme.badgeBorder}`,
                        }}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${feedbackLoading ? 'animate-spin' : ''}`} />
                        <span>
                          {feedbackLoading
                            ? 'Reflecting on your call...'
                            : transcripts.filter((t) => t.sender === 'user').length < 2
                              ? 'Speak at least 2 turns for feedback'
                              : 'Get confidence tips from this call'}
                        </span>
                      </button>
                    </div>
                  )}

                  {callInsights && (
                    <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-4 space-y-3">
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-[#F5F3F7]">What went well</p>
                        <ul className="space-y-1">
                          {callInsights.highlights.map((item, idx) => (
                            <li key={idx} className="text-xs text-[#F5F3F7]/85 leading-relaxed">
                              · {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-[#F5F3F7]">Gentle next-call tips</p>
                        <ul className="space-y-1">
                          {callInsights.gentleTips.map((item, idx) => (
                            <li key={idx} className="text-xs text-[#9A94A6] leading-relaxed">
                              · {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <p className="text-xs italic text-[#F5F3F7]/90 pt-1">
                        {callInsights.encouragement}
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setPhase('setup')}
                      className="min-h-[44px] rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-medium text-[#F5F3F7] transition-colors cursor-pointer"
                    >
                      Call again
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[44px] rounded-2xl text-xs font-semibold text-[#F5F3F7] transition-colors cursor-pointer"
                      style={{
                        background: theme.userBubbleGradient,
                        border: `1px solid ${theme.userBubbleBorder}`,
                      }}
                    >
                      Back to chat
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
