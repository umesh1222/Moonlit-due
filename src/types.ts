export type RelationshipMode = 'stranger' | 'close_friend' | 'crush' | 'girlfriend';

export type PersonalityFlavor = 'warm_listener' | 'playful_witty' | 'calm_soft';

export type AvatarId =
  | 'cafe_warmth'
  | 'twilight_rain'
  | 'golden_hour'
  | 'velvet_evening'
  | 'midnight_lofi';

export type MemoryCategory = 'interest' | 'life_event' | 'goal' | 'preference' | 'mood';

export type MemorySource = 'auto' | 'manual';

export type ChatLanguage = 'auto' | 'tenglish' | 'english' | 'hinglish' | 'tanglish';

export type CompanionGender = 'female' | 'male';

export type CallType = 'audio' | 'video';

export const ADMIN_EMAIL = 'reddyumesh341@gmail.com';

export const VALIDATION_LIMITS = {
  MAX_ID_LENGTH: 128,
  MAX_NAME_LENGTH: 40,
  MAX_MESSAGE_LENGTH: 2000,
  MAX_MEMORY_LENGTH: 280,
} as const;

export interface UserProfile {
  userId: string;
  userName: string;
  companionName: string;
  companionGender?: CompanionGender;
  relationshipMode: RelationshipMode;
  personalityFlavor: PersonalityFlavor;
  avatarId: AvatarId;
  chatLanguage: ChatLanguage;
  onboardingCompleted: boolean;
  conversationTurns: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  sender: 'user' | 'companion';
  text: string;
  read: boolean;
  modeAtTime: RelationshipMode;
  createdAtMs: number;
  pendingSync?: boolean;
}

export interface UserMemory {
  id: string;
  userId: string;
  content: string;
  category: MemoryCategory;
  source: MemorySource;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ConversationInsights {
  highlights: string[];
  gentleTips: string[];
  encouragement: string;
}

export interface ModeThemeConfig {
  id: RelationshipMode;
  label: string;
  shortLabel: string;
  tagline: string;
  description: string;
  previewText: string;
  accentHex: string;
  secondaryHex: string;
  glowRgba: string;
  glowSoftRgba: string;
  userBubbleGradient: string;
  userBubbleBorder: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  ringColor: string;
}

export const RELATIONSHIP_MODES: Record<RelationshipMode, ModeThemeConfig> = {
  stranger: {
    id: 'stranger',
    label: 'Stranger',
    shortLabel: 'Stranger',
    tagline: 'Mysterious, calm, low-pressure',
    description: 'A little guarded and brief at first, warming up naturally as you talk.',
    previewText: '“hey, couldn’t sleep either? kinda quiet out tonight.”',
    accentHex: '#4F6D9A',
    secondaryHex: '#8FA4C4',
    glowRgba: 'rgba(79, 109, 154, 0.34)',
    glowSoftRgba: 'rgba(143, 164, 196, 0.14)',
    userBubbleGradient: 'linear-gradient(135deg, rgba(79, 109, 154, 0.52), rgba(55, 78, 114, 0.62))',
    userBubbleBorder: 'rgba(143, 164, 196, 0.24)',
    badgeBg: 'rgba(79, 109, 154, 0.18)',
    badgeText: '#B7CAE6',
    badgeBorder: 'rgba(143, 164, 196, 0.26)',
    ringColor: 'rgba(79, 109, 154, 0.55)',
  },
  close_friend: {
    id: 'close_friend',
    label: 'Close Friend',
    shortLabel: 'Close Friend',
    tagline: 'Relaxed, cheerful, easygoing',
    description: 'Effortless banter, gentle teasing, and someone genuinely in your corner.',
    previewText: '“okay be honest, did you actually eat dinner or just survive on snacks again lol”',
    accentHex: '#D98A5F',
    secondaryHex: '#EAB495',
    glowRgba: 'rgba(217, 138, 95, 0.32)',
    glowSoftRgba: 'rgba(234, 180, 149, 0.14)',
    userBubbleGradient: 'linear-gradient(135deg, rgba(217, 138, 95, 0.48), rgba(168, 97, 62, 0.58))',
    userBubbleBorder: 'rgba(234, 180, 149, 0.25)',
    badgeBg: 'rgba(217, 138, 95, 0.17)',
    badgeText: '#F2C3A7',
    badgeBorder: 'rgba(234, 180, 149, 0.28)',
    ringColor: 'rgba(217, 138, 95, 0.55)',
  },
  crush: {
    id: 'crush',
    label: 'Crush (Slow Burn)',
    shortLabel: 'Crush',
    tagline: 'Sweet, subtle tension, gradually warming',
    description: 'A little shy, quietly curious about you, with soft compliments that build over time.',
    previewText: '“not gonna lie, i was kinda hoping you’d text tonight… how was your day?”',
    accentHex: '#C06C84',
    secondaryHex: '#E096A8',
    glowRgba: 'rgba(192, 108, 132, 0.34)',
    glowSoftRgba: 'rgba(224, 150, 168, 0.14)',
    userBubbleGradient: 'linear-gradient(135deg, rgba(192, 108, 132, 0.5), rgba(145, 74, 96, 0.6))',
    userBubbleBorder: 'rgba(224, 150, 168, 0.26)',
    badgeBg: 'rgba(192, 108, 132, 0.18)',
    badgeText: '#EDB3C2',
    badgeBorder: 'rgba(224, 150, 168, 0.28)',
    ringColor: 'rgba(192, 108, 132, 0.55)',
  },
  girlfriend: {
    id: 'girlfriend',
    label: 'Girlfriend',
    shortLabel: 'Girlfriend',
    tagline: 'Warm, intimate, emotionally close',
    description: 'Affectionate and deeply attentive, checking in warmly on your day and your mood.',
    previewText: '“hey you 🌙 i missed talking to you today. come tell me how everything went.”',
    accentHex: '#D46A7E',
    secondaryHex: '#EBA0AF',
    glowRgba: 'rgba(212, 106, 126, 0.36)',
    glowSoftRgba: 'rgba(235, 160, 175, 0.15)',
    userBubbleGradient: 'linear-gradient(135deg, rgba(212, 106, 126, 0.52), rgba(161, 69, 89, 0.62))',
    userBubbleBorder: 'rgba(235, 160, 175, 0.26)',
    badgeBg: 'rgba(212, 106, 126, 0.19)',
    badgeText: '#F4B8C4',
    badgeBorder: 'rgba(235, 160, 175, 0.28)',
    ringColor: 'rgba(212, 106, 126, 0.58)',
  },
};

export const RELATIONSHIP_MODE_LIST: ModeThemeConfig[] = [
  RELATIONSHIP_MODES.stranger,
  RELATIONSHIP_MODES.close_friend,
  RELATIONSHIP_MODES.crush,
  RELATIONSHIP_MODES.girlfriend,
];

export interface PersonalityConfig {
  id: PersonalityFlavor;
  label: string;
  description: string;
}

export const PERSONALITY_FLAVORS: Record<PersonalityFlavor, PersonalityConfig> = {
  warm_listener: {
    id: 'warm_listener',
    label: 'Warm & Deep Listener',
    description: 'Thoughtful, empathetic, notices the little things you share.',
  },
  playful_witty: {
    id: 'playful_witty',
    label: 'Playful & Witty',
    description: 'Quick-humored, lighthearted, brings easy teasing and laughs.',
  },
  calm_soft: {
    id: 'calm_soft',
    label: 'Calm & Soft-Spoken',
    description: 'Unhurried, grounding, cozy late-night quiet energy.',
  },
};

export const PERSONALITY_FLAVOR_LIST: PersonalityConfig[] = [
  PERSONALITY_FLAVORS.warm_listener,
  PERSONALITY_FLAVORS.playful_witty,
  PERSONALITY_FLAVORS.calm_soft,
];

export interface AvatarOption {
  id: AvatarId;
  label: string;
  src: string;
  fallbackGradient: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
  {
    id: 'cafe_warmth',
    label: 'Café Dusk',
    src: '/src/assets/images/avatar_cafe_warmth_1796002586655.jpg',
    fallbackGradient: 'linear-gradient(135deg, #4B3832, #23191E)',
  },
  {
    id: 'twilight_rain',
    label: 'Rainy Window',
    src: '/src/assets/images/avatar_twilight_rain_1796002585178.jpg',
    fallbackGradient: 'linear-gradient(135deg, #32445C, #1B1E2B)',
  },
  {
    id: 'golden_hour',
    label: 'Golden Hour',
    src: '/src/assets/images/avatar_golden_hour_1796002588338.jpg',
    fallbackGradient: 'linear-gradient(135deg, #7A4F3B, #2B1F1D)',
  },
  {
    id: 'velvet_evening',
    label: 'Candlelit Glow',
    src: '/src/assets/images/avatar_velvet_evening_1796002588811.jpg',
    fallbackGradient: 'linear-gradient(135deg, #6E3B4B, #231820)',
  },
  {
    id: 'midnight_lofi',
    label: 'Late Library',
    src: '/src/assets/images/avatar_midnight_lofi_1796002591278.jpg',
    fallbackGradient: 'linear-gradient(135deg, #3B4254, #1B1A24)',
  },
];

export function getAvatarById(id: AvatarId): AvatarOption {
  return AVATAR_OPTIONS.find((item) => item.id === id) ?? AVATAR_OPTIONS[0];
}

export const SUGGESTED_COMPANION_NAMES = ['Maya', 'Clara', 'Nora', 'Elena', 'Hana'];

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  interest: 'Interest',
  life_event: 'Life',
  goal: 'Goal',
  preference: 'Favorite',
  mood: 'Feeling',
};

export interface ChatLanguageConfig {
  id: ChatLanguage;
  label: string;
  shortLabel: string;
  description: string;
  sample: string;
}

export const CHAT_LANGUAGES: Record<ChatLanguage, ChatLanguageConfig> = {
  tenglish: {
    id: 'tenglish',
    label: 'Tenglish (Telugu in English)',
    shortLabel: 'Tenglish',
    description: 'Casual Telugu written in English letters with cute natural words.',
    sample: '“em chestunnav ra? tinnava leda?”',
  },
  auto: {
    id: 'auto',
    label: 'Auto-match my language',
    shortLabel: 'Auto',
    description: 'Mirrors Tenglish, English, or whatever language you type in.',
    sample: 'Switches smoothly to match how you text.',
  },
  english: {
    id: 'english',
    label: 'English',
    shortLabel: 'English',
    description: 'Warm, casual late-night English.',
    sample: '“hey you, how was your day honestly?”',
  },
  hinglish: {
    id: 'hinglish',
    label: 'Hinglish',
    shortLabel: 'Hinglish',
    description: 'Casual Hindi written in English letters.',
    sample: '“kya kar rahe ho yaar? sab theek?”',
  },
  tanglish: {
    id: 'tanglish',
    label: 'Tanglish',
    shortLabel: 'Tanglish',
    description: 'Casual Tamil written in English letters.',
    sample: '“enna panra da? saaptiya illaya?”',
  },
};

export const CHAT_LANGUAGE_LIST: ChatLanguageConfig[] = [
  CHAT_LANGUAGES.tenglish,
  CHAT_LANGUAGES.auto,
  CHAT_LANGUAGES.english,
  CHAT_LANGUAGES.hinglish,
  CHAT_LANGUAGES.tanglish,
];

export interface DirectRoom {
  id: string;
  roomId: string;
  roomName: string;
  createdBy: string;
  participantIds: string[];
  participantNames: Record<string, string>;
  isJoinable: boolean;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageAtMs: number;
  typingUserId: string;
  typingUpdatedAtMs: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DirectMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  text: string;
  readBy: string[];
  reaction: string;
  createdAtMs: number;
  pendingSync?: boolean;
}

export const QUICK_REACTIONS = ['❤️', '😂', '👍', '🔥', '🥹'] as const;

export type DirectCallStatus = 'ringing' | 'connected' | 'declined' | 'ended';

export interface DirectCall {
  id: string;
  roomId: string;
  callId: string;
  callerId: string;
  callerName: string;
  calleeId: string;
  calleeName: string;
  callType: CallType;
  status: DirectCallStatus;
  offerSdp: string;
  answerSdp: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DirectCallCandidate {
  id: string;
  roomId: string;
  callId: string;
  senderId: string;
  candidate: string;
  sdpMid: string;
  sdpMLineIndex: number;
  createdAtMs: number;
}

