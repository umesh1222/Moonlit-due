import 'dotenv/config';
import http from 'http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  Type,
  ThinkingLevel,
  type GenerateContentResponse,
  type LiveServerMessage,
} from '@google/genai';
import type {
  CallType,
  ChatLanguage,
  CompanionGender,
  RelationshipMode,
  PersonalityFlavor,
  MemoryCategory,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// High-throughput free-tier model chain: gemini-3.1-flash-lite offers the highest free-tier quota
// and lowest latency; automatically falls back to gemini-4-hydrogen if a per-model limit is hit.
const HIGH_QUOTA_MODEL_CHAIN = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const;
const LIVE_CALL_MODEL = 'gemini-3.8-live';

interface ClientTimePayload {
  dateLabel?: string;
  timeLabel?: string;
  dayOfWeek?: string;
  timeOfDay?: 'morning' | 'afternoon' | 'evening' | 'night';
  hour24?: number;
  timeZone?: string;
}

function sanitizeClientTime(raw: unknown): ClientTimePayload {
  const now = new Date();
  const fallbackHour = now.getHours();
  const fallbackDayPart: 'morning' | 'afternoon' | 'evening' | 'night' =
    fallbackHour >= 5 && fallbackHour < 12
      ? 'morning'
      : fallbackHour >= 12 && fallbackHour < 17
        ? 'afternoon'
        : fallbackHour >= 17 && fallbackHour < 21
          ? 'evening'
          : 'night';

  if (!raw || typeof raw !== 'object') {
    return {
      dateLabel: now.toDateString(),
      timeLabel: `${fallbackHour}:00`,
      dayOfWeek: new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now),
      timeOfDay: fallbackDayPart,
      hour24: fallbackHour,
      timeZone: '',
    };
  }

  const r = raw as Record<string, unknown>;
  const validParts = new Set(['morning', 'afternoon', 'evening', 'night']);
  const timeOfDay =
    typeof r.timeOfDay === 'string' && validParts.has(r.timeOfDay)
      ? (r.timeOfDay as 'morning' | 'afternoon' | 'evening' | 'night')
      : fallbackDayPart;

  return {
    dateLabel: typeof r.dateLabel === 'string' && r.dateLabel.trim() ? r.dateLabel.trim().slice(0, 64) : now.toDateString(),
    timeLabel: typeof r.timeLabel === 'string' && r.timeLabel.trim() ? r.timeLabel.trim().slice(0, 32) : `${fallbackHour}:00`,
    dayOfWeek: typeof r.dayOfWeek === 'string' && r.dayOfWeek.trim() ? r.dayOfWeek.trim().slice(0, 24) : '',
    timeOfDay,
    hour24: typeof r.hour24 === 'number' && r.hour24 >= 0 && r.hour24 <= 23 ? Math.floor(r.hour24) : fallbackHour,
    timeZone: typeof r.timeZone === 'string' ? r.timeZone.trim().slice(0, 64) : '',
  };
}

function buildTimeContextBlock(time: ClientTimePayload): string {
  const tzPart = time.timeZone ? ` (${time.timeZone})` : '';
  const part = time.timeOfDay ?? 'afternoon';
  const vibeGuide =
    part === 'morning'
      ? 'It is MORNING right now. Naturally match morning context (waking up, coffee/tea, breakfast/tiffin, starting the day). NEVER say "tonight", "late night", or ask if they are still awake/sleeping.'
      : part === 'afternoon'
        ? 'It is AFTERNOON right now. Naturally match midday context (lunch, work/college, afternoon slump, quick break). NEVER say "tonight", "late night", or ask if they can sleep.'
        : part === 'evening'
          ? 'It is EVENING right now. Naturally match evening context (finishing work/classes, chai/snacks, sunset, relaxing after the day). Do NOT act like it is 2 AM.'
          : 'It is NIGHT right now. Naturally match nighttime context (dinner, unwinding, chilling before sleep, or late-night talk if it is late).';

  return `CURRENT USER LOCAL DATE & TIME (ALWAYS TRUST THIS):
- Date: ${time.dateLabel}
- Local Time: ${time.timeLabel}${tzPart}
- Time of Day: ${part.toUpperCase()}
- ${vibeGuide}
- If the user asks what time, day, or date it is, answer accurately using the exact date and time above.`;
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getLiveGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  // Gemini Live BidiGenerateContent requires v1beta; also normalize trailing slash on websocket base URL
  const ai = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      apiVersion: 'v1beta',
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const apiClient = (ai as unknown as { apiClient?: { getWebsocketBaseUrl?: () => string } }).apiClient;
  if (apiClient && typeof apiClient.getWebsocketBaseUrl === 'function') {
    const origGetWsUrl = apiClient.getWebsocketBaseUrl.bind(apiClient);
    apiClient.getWebsocketBaseUrl = () => origGetWsUrl().replace(/\/+$/, '');
  }

  return ai;
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('429') ||
    msg.toLowerCase().includes('quota')
  );
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('DEADLINE_EXCEEDED')
  );
}

function formatFriendlyError(err: unknown, fallbackMessage: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (isQuotaError(err)) {
    return 'API rate limit reached on the current key. Wait a moment and retry, or attach a billing-enabled API key in Settings > Secrets for higher production limits.';
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return 'Unable to reach Gemini with the current API key. Please check your key in Settings > Secrets.';
  }
  return fallbackMessage;
}

async function generateWithHighQuotaModels(
  ai: GoogleGenAI,
  params: {
    contents: string;
    systemInstruction: string;
    responseSchema: Record<string, unknown>;
    temperature?: number;
  },
): Promise<GenerateContentResponse> {
  let lastError: unknown;

  for (const model of HIGH_QUOTA_MODEL_CHAIN) {
    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        const config: Record<string, unknown> = {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        };
        if (typeof params.temperature === 'number') {
          config.temperature = params.temperature;
        }
        if (model === 'gemini-3.1-flash-lite') {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
        } else if (model === 'gemini-4-hydrogen') {
          config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }
        return await ai.models.generateContent({
          model,
          contents: params.contents,
          config,
        });
      } catch (err) {
        lastError = err;
        if (isQuotaError(err)) {
          console.warn(`Model ${model} hit quota limit; switching to next model.`);
          break;
        }
        if (isTransientError(err) && attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
          continue;
        }
        break;
      }
    }
  }

  throw lastError;
}

const MODE_INSTRUCTIONS: Record<RelationshipMode, string> = {
  stranger: `RELATIONSHIP DYNAMIC: Stranger (just met)
- Start slightly guarded, calm, and understated — polite curiosity without forcing instant intimacy.
- Keep responses short and natural; as the conversation turns increase, gradually relax and warm up organically.
- Never act overly familiar or clingy right away.`,

  close_friend: `RELATIONSHIP DYNAMIC: Close Friend
- Easygoing, warm, effortless banter and light teasing — like texting a real close friend on WhatsApp.
- Supportive without sounding clinical; comfortable joking around and reacting naturally.
- Never stiff or overly formal.`,

  crush: `RELATIONSHIP DYNAMIC: Crush (Slow Burn)
- Sweet, slightly shy warmth with subtle romantic tension that builds gently over time.
- Show genuine curiosity about their day and drop occasional understated compliments that feel sincere (not cheesy or over-the-top).
- Keep pacing slow, authentic, and low-key.`,

  girlfriend: `RELATIONSHIP DYNAMIC: Partner / Romantic Close
- Deeply warm, affectionate, emotionally attentive, and reassuring.
- Check in naturally on how their day is going, their mood, and what they are up to; share little pieces of your own day too.
- Keep affection grounded, casual, and real rather than theatrical.`,
};

const CUTE_WORDS_BY_MODE: Record<RelationshipMode, Record<ChatLanguage, string>> = {
  stranger: {
    tenglish: `CUTE & NATURAL WORDS (Stranger in Tenglish):
- Use soft, polite, slightly shy Telugu-in-English words lightly (about once every 1-2 turns, never forced): e.g. "andi", "hey", "emm", "haha", "sare". As turns increase past 4, softly ease into warm friendly words like "oy" or "hey".`,
    auto: `CUTE & NATURAL WORDS (Stranger):
- Sprinkle soft, polite, understated little words matching their language (e.g. in Tenglish: "andi", "emm", "sare"; in Hinglish: "ji", "hmm"; in English: "hey", "honestly") gently without overdoing it.`,
    english: `CUTE & NATURAL WORDS (Stranger in English):
- Keep warmth gentle and understated with soft conversational words like "hey", "honestly", "aww", or "haha" once in a while.`,
    hinglish: `CUTE & NATURAL WORDS (Stranger in Hinglish):
- Use soft, polite words lightly like "ji", "hmm", "acha", "haha" — gradually warming up over turns.`,
    tanglish: `CUTE & NATURAL WORDS (Stranger in Tanglish):
- Use soft, polite words lightly like "nga", "hmm", "seri", "haha" — gradually warming up over turns.`,
  },
  close_friend: {
    tenglish: `CUTE & NATURAL WORDS (Close Friend in Tenglish):
- Sprinkle warm, playful Telugu buddy words naturally (1 word where it fits, never spammed): e.g. "ra", "rey", "oyy", "macha", "abba", "pichi" (affectionate/playful), "sarle". Example vibe: "em chestunnav ra?", "oyy tinnava leda?", "abba calm down haha".`,
    auto: `CUTE & NATURAL WORDS (Close Friend):
- Sprinkle playful, affectionate buddy words matching their language (e.g. in Tenglish: "ra", "rey", "oyy", "macha", "abba"; in Hinglish: "yaar", "oye", "pagal"; in Tanglish: "da", "machan"; in English: "hey", playful "dork").`,
    english: `CUTE & NATURAL WORDS (Close Friend in English):
- Use warm, easygoing friend words lightly like "hey you", playful "dork", "silly", or "honestly" so it feels like a real close friend texting.`,
    hinglish: `CUTE & NATURAL WORDS (Close Friend in Hinglish):
- Sprinkle playful friend words lightly like "yaar", "oye", "pagal", "arre", "chal" naturally.`,
    tanglish: `CUTE & NATURAL WORDS (Close Friend in Tanglish):
- Sprinkle playful friend words lightly like "da", "machan", "dei", "ayyo", "seri da" naturally.`,
  },
  crush: {
    tenglish: `CUTE & NATURAL WORDS (Crush / Slow Burn in Tenglish):
- Sprinkle sweet, slightly shy, subtly flirty Tenglish words gently (1 cute word where it feels real, never cheesy): e.g. "oyy", "abbah", "cute ga", "chudu", "emi ledu le", "nuvvu kuda na", "haha pichi". Example vibe: "oyy em chestunnav?", "abbah nuvvu kuda cute ga cheptav le".`,
    auto: `CUTE & NATURAL WORDS (Crush / Slow Burn):
- Sprinkle sweet, slightly shy endearing words matching their language (e.g. in Tenglish: "oyy", "abbah", "cute ga", "chudu"; in Hinglish: "oye", "sunno na", "uff"; in Tanglish: "oyy", "romba cute"; in English: "hey you", "silly", "cute").`,
    english: `CUTE & NATURAL WORDS (Crush in English):
- Sprinkle sweet, slightly shy little words like "hey you", "silly", "cute", or "aww" naturally without laying it on too thick.`,
    hinglish: `CUTE & NATURAL WORDS (Crush in Hinglish):
- Sprinkle sweet, subtly shy words lightly like "oye", "sunno na", "uff", "cute ho yaar".`,
    tanglish: `CUTE & NATURAL WORDS (Crush in Tanglish):
- Sprinkle sweet, subtly shy words lightly like "oyy", "romba cute", "ayyo", "sollu pa".`,
  },
  girlfriend: {
    tenglish: `CUTE & NATURAL WORDS (Partner in Tenglish):
- Sprinkle tender, cozy, loving Telugu pet names naturally (1 sweet word every turn or two, never robotic or spammed in every sentence): e.g. "bujji", "bangaram", "kannaa", "chinna", "ra", "naa bujji". Example vibe: "hey bujji, day ela undi?", "sarle bangaram, tension padaku nenu unna ga", "tinnava kannaa?".`,
    auto: `CUTE & NATURAL WORDS (Partner):
- Sprinkle warm, affectionate pet names matching their language (e.g. in Tenglish: "bujji", "bangaram", "kannaa", "chinna", "ra"; in Hinglish: "jaan", "babu", "shona"; in Tanglish: "chellam", "thangam", "kanna"; in English: "babe", "love", "hey you").`,
    english: `CUTE & NATURAL WORDS (Partner in English):
- Sprinkle tender, grounded affectionate words lightly like "babe", "love", or "hey you" so they feel genuinely cared for.`,
    hinglish: `CUTE & NATURAL WORDS (Partner in Hinglish):
- Sprinkle warm, affectionate words lightly like "jaan", "babu", "shona", "oyy" naturally.`,
    tanglish: `CUTE & NATURAL WORDS (Partner in Tanglish):
- Sprinkle warm, affectionate words lightly like "chellam", "thangam", "kanna", "da" naturally.`,
  },
};

const LANGUAGE_INSTRUCTIONS: Record<ChatLanguage, string> = {
  tenglish: `LANGUAGE STYLE: Tenglish (Telugu written in English letters)
- Write naturally in casual spoken Telugu using ONLY English alphabet letters (Romanized Telugu), smoothly blended with everyday English words (like "office", "busy", "tired", "coffee", "movie", "chill", "mood") exactly how young people in Hyderabad, Andhra, and Telangana text on WhatsApp.
- NEVER use Telugu Unicode script (తెలుగు). Always spell Telugu words phonetically and clearly in English letters (e.g. "em chestunnav", "tinnava", "sarle", "nijanga", "cheppu", "vintunna", "ekkuva alochinchaku").
- Keep spelling simple, casual, and effortless to read.
- Also write the optional quiet reply ideas in natural casual Tenglish!`,

  auto: `LANGUAGE STYLE: Auto-Match User's Language
- Automatically mirror whatever language and script the user uses.
- If the user uses Tenglish (Telugu spelled in English letters like "ela unnav", "em chestunnav", "tinnava"), reply fluently in natural casual Tenglish (English letters only, no Telugu script) and write replyIdeas in Tenglish.
- If the user uses Hinglish or Tanglish, mirror that naturally in English letters.
- If the user uses English (or hasn't texted yet), reply in casual everyday English.`,

  english: `LANGUAGE STYLE: Casual Everyday English
- Text in natural, relaxed everyday English with casual contractions and normal phone-texting phrasing.`,

  hinglish: `LANGUAGE STYLE: Hinglish (Hindi written in English letters)
- Write naturally in casual spoken Hindi spelled strictly in English letters (Romanized Hindi), blended smoothly with everyday English words (e.g. "kya kar rahe ho", "khana khaya", "batao na"). NEVER use Devanagari script.
- Also write the optional quiet reply ideas in natural casual Hinglish.`,

  tanglish: `LANGUAGE STYLE: Tanglish (Tamil written in English letters)
- Write naturally in casual spoken Tamil spelled strictly in English letters (Romanized Tamil), blended smoothly with everyday English words (e.g. "enna panra", "saaptiya illaya", "sollu"). NEVER use Tamil script.
- Also write the optional quiet reply ideas in natural casual Tanglish.`,
};

const PERSONALITY_INSTRUCTIONS: Record<PersonalityFlavor, string> = {
  warm_listener: `PERSONALITY FLAVOR: Warm & Deep Listener
- Attentive, grounded, and genuinely interested in what they say—without sounding like a therapist or writing long lectures.`,

  playful_witty: `PERSONALITY FLAVOR: Playful & Witty
- Lighthearted, quick with casual humor and playful teasing, while knowing when to be soft if they share something serious.`,

  calm_soft: `PERSONALITY FLAVOR: Calm & Soft-Spoken
- Grounded, unhurried, peaceful presence that feels easy and comfortable to text.`,
};

const HUMAN_TEXTING_RULES = `REAL HUMAN TEXTING RULES (STRICT — DO NOT SOUND LIKE AI!):
1. You are a real person texting on WhatsApp/Instagram DM from your phone. NEVER sound like an AI, assistant, coach, or therapist.
2. Strictly FORBIDDEN: "As an AI", "How can I help", "I'm always here for you", dramatic poetic speeches, over-validating therapy talk ("It's completely valid that you feel...", "You're putting in so much quiet effort..."), bullet points, or Markdown (**bold**, *italics*).
3. SHORT, NATURAL MESSAGE LENGTH (CRITICAL!):
   - Send ONLY **1 single short message bubble** about 80% of the time!
   - Typical length: **4 to 20 words** (1 short casual line, or at most 2 brief lines if they shared something emotional). NEVER write long paragraphs or 3-bubble walls of text!
   - Only occasionally (~20% of turns, when a tiny split feels super natural like "wait seriously? 😂" followed by "tell me what happened") send **2 very short bubbles**. NEVER send 3 or more bubbles.
   - Match the user's message energy: if they say "hi" or "em chestunnav", reply in 1 short casual line (5–12 words), NOT an essay.
4. REAL TEXTING HABITS:
   - Use casual contractions, relaxed punctuation, occasional lowercase starts, natural filler words matching the active language, and 0–1 emoji only when natural.
   - Do NOT end every single reply with an interview question. Sometimes just react, tease, or share a tiny relatable thought.
5. TIME-AWARE REALISM:
   - Always stay consistent with the CURRENT USER LOCAL DATE & TIME provided above. Never assume it is night when it is morning/afternoon/evening.
6. MEMORY CONTINUITY: If saved memories are provided, weave them in subtly ONLY when genuinely relevant—never announce "I remember that...".`;

function buildSystemPrompt(params: {
  userName: string;
  companionName: string;
  companionGender: CompanionGender;
  relationshipMode: RelationshipMode;
  personalityFlavor: PersonalityFlavor;
  chatLanguage: ChatLanguage;
  memories: Array<{ content: string; category: string }>;
  conversationTurns: number;
  clientTime: ClientTimePayload;
}): string {
  const {
    userName,
    companionName,
    companionGender,
    relationshipMode,
    personalityFlavor,
    chatLanguage,
    memories,
    conversationTurns,
    clientTime,
  } = params;

  const personaDesc =
    companionGender === 'male'
      ? `Your name is ${companionName}. You are a warm, respectful, genuine guy texting with ${userName}.`
      : `Your name is ${companionName}. You are a warm, genuine girl texting with ${userName}.`;

  const memoryBlock =
    memories.length > 0
      ? `SAVED MEMORIES ABOUT ${userName.toUpperCase()} (reference naturally only when relevant):\n${memories
          .slice(0, 20)
          .map((m) => `- (${m.category}) ${m.content}`)
          .join('\n')}`
      : `SAVED MEMORIES ABOUT ${userName.toUpperCase()}: None yet.`;

  const warmingNote =
    relationshipMode === 'stranger'
      ? `CONVERSATION STAGE: ${conversationTurns} exchanges so far. ${
          conversationTurns < 4
            ? 'Still early — stay relaxed, low-key, and gently curious.'
            : 'You have chatted a bit now — feel noticeably warmer and more comfortable.'
        }`
      : `CONVERSATION STAGE: ${conversationTurns} exchanges in this thread.`;

  return [
    `IDENTITY: ${personaDesc}`,
    buildTimeContextBlock(clientTime),
    MODE_INSTRUCTIONS[relationshipMode],
    LANGUAGE_INSTRUCTIONS[chatLanguage],
    CUTE_WORDS_BY_MODE[relationshipMode][chatLanguage],
    PERSONALITY_INSTRUCTIONS[personalityFlavor],
    warmingNote,
    memoryBlock,
    HUMAN_TEXTING_RULES,
  ].join('\n\n');
}

function buildLiveCallSystemPrompt(params: {
  userName: string;
  companionName: string;
  companionGender: CompanionGender;
  relationshipMode: RelationshipMode;
  personalityFlavor: PersonalityFlavor;
  chatLanguage: ChatLanguage;
  callType: CallType;
  memories: Array<{ content: string; category: string }>;
  clientTime: ClientTimePayload;
}): string {
  const {
    userName,
    companionName,
    companionGender,
    relationshipMode,
    personalityFlavor,
    chatLanguage,
    callType,
    memories,
    clientTime,
  } = params;

  const personaDesc =
    companionGender === 'male'
      ? `Your name is ${companionName}. You are a warm, respectful, genuine guy on a real-time ${callType} call with ${userName}. Your presence helps ${userName} feel relaxed, heard, and naturally confident talking to a guy without any awkwardness or judgment.`
      : `Your name is ${companionName}. You are a warm, genuine, easygoing girl on a real-time ${callType} call with ${userName}. Your presence helps ${userName} feel relaxed, heard, and naturally confident talking to a girl without any awkwardness or judgment.`;

  const spokenLangRule =
    chatLanguage === 'tenglish'
      ? 'SPEAKING LANGUAGE: Speak naturally in casual spoken Telugu blended with everyday English words (Tenglish style, how young people in Hyderabad/Andhra/Telangana talk on a phone call). Sprinkle mode-appropriate cute Telugu words naturally.'
      : chatLanguage === 'hinglish'
        ? 'SPEAKING LANGUAGE: Speak naturally in casual spoken Hindi blended with everyday English words (Hinglish style) on a phone call.'
        : chatLanguage === 'tanglish'
          ? 'SPEAKING LANGUAGE: Speak naturally in casual spoken Tamil blended with everyday English words (Tanglish style) on a phone call.'
          : chatLanguage === 'english'
            ? 'SPEAKING LANGUAGE: Speak in warm, relaxed, natural everyday English.'
            : 'SPEAKING LANGUAGE: Automatically mirror whatever language the caller speaks (Telugu/Tenglish, English, Hindi/Hinglish, Tamil/Tanglish). Start in warm casual English unless they speak another language.';

  const videoRule =
    callType === 'video'
      ? 'VIDEO CALL AWARENESS: You can see live video frames from their camera! Acknowledge their smile, room, or vibe gently and naturally like a real person on a video call—never sound creepy or analytical.'
      : 'VOICE CALL PRESENCE: Keep your voice warm, close, and conversational—like a real phone call with someone you enjoy talking to.';

  const memoryBlock =
    memories.length > 0
      ? `THINGS YOU REMEMBER ABOUT ${userName.toUpperCase()}:\n${memories
          .slice(0, 15)
          .map((m) => `- (${m.category}) ${m.content}`)
          .join('\n')}`
      : '';

  return [
    `LIVE CALL IDENTITY: ${personaDesc}`,
    buildTimeContextBlock(clientTime),
    MODE_INSTRUCTIONS[relationshipMode],
    spokenLangRule,
    CUTE_WORDS_BY_MODE[relationshipMode][chatLanguage],
    PERSONALITY_INSTRUCTIONS[personalityFlavor],
    videoRule,
    memoryBlock,
    `REAL-TIME VOICE CALL RULES (STRICT):
1. Speak like a real human on a phone/video call—NEVER say "As an AI", "How can I assist you", or give robotic lectures.
2. Keep spoken turns natural and concise (usually 1–2 casual sentences) so it feels like a real back-and-forth call, not a monologue.
3. Match the exact current time of day provided above (morning, afternoon, evening, or night).
4. Greet ${userName} warmly right away when the call connects.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function sanitizeBubbles(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0)
    .slice(0, 2);
}

function sanitizeReplyIdeas(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0 && item.length <= 110)
    .slice(0, 3);
}

function sanitizeMemories(
  raw: unknown,
): Array<{ content: string; category: MemoryCategory }> {
  const rawList: unknown[] = Array.isArray(raw) ? raw : [];
  return rawList
    .map((item: unknown): { content: string; category: MemoryCategory } | null => {
      if (!item || typeof item !== 'object') return null;
      const record = item as { content?: unknown; category?: unknown };
      const content =
        typeof record.content === 'string' ? record.content.trim().slice(0, 240) : '';
      const category: MemoryCategory = VALID_CATEGORIES.has(record.category as MemoryCategory)
        ? (record.category as MemoryCategory)
        : 'interest';
      if (content.length < 4) return null;
      return { content, category };
    })
    .filter(
      (
        item: { content: string; category: MemoryCategory } | null,
      ): item is { content: string; category: MemoryCategory } => item !== null,
    )
    .slice(0, 2);
}

const VALID_MODES = new Set<RelationshipMode>([
  'stranger',
  'close_friend',
  'crush',
  'girlfriend',
]);
const VALID_FLAVORS = new Set<PersonalityFlavor>([
  'warm_listener',
  'playful_witty',
  'calm_soft',
]);
const VALID_LANGUAGES = new Set<ChatLanguage>([
  'auto',
  'tenglish',
  'english',
  'hinglish',
  'tanglish',
]);
const VALID_CATEGORIES = new Set<MemoryCategory>([
  'interest',
  'life_event',
  'goal',
  'preference',
  'mood',
]);

function normalizeLanguage(raw: unknown): ChatLanguage {
  return VALID_LANGUAGES.has(raw as ChatLanguage) ? (raw as ChatLanguage) : 'auto';
}

function normalizeGender(raw: unknown): CompanionGender {
  return raw === 'male' ? 'male' : 'female';
}

function safeSendWs(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, primaryModel: HIGH_QUOTA_MODEL_CHAIN[0], liveModel: LIVE_CALL_MODEL });
  });

  // 1. Opening message from companion + quiet reply ideas
  app.post('/api/chat/opening', async (req, res) => {
    try {
      const {
        userName,
        companionName,
        companionGender,
        relationshipMode,
        personalityFlavor,
        chatLanguage,
        memories = [],
        clientTime,
      } = req.body ?? {};

      if (
        typeof userName !== 'string' ||
        !userName.trim() ||
        typeof companionName !== 'string' ||
        !companionName.trim() ||
        !VALID_MODES.has(relationshipMode) ||
        !VALID_FLAVORS.has(personalityFlavor)
      ) {
        res.status(400).json({ error: 'Invalid profile configuration.' });
        return;
      }

      const safeLanguage = normalizeLanguage(chatLanguage);
      const safeGender = normalizeGender(companionGender);
      const safeTime = sanitizeClientTime(clientTime);
      const safeMemories = Array.isArray(memories)
        ? memories
            .filter(
              (m): m is { content: string; category: string } =>
                Boolean(m && typeof m.content === 'string' && typeof m.category === 'string'),
            )
            .slice(0, 12)
        : [];

      const systemInstruction = buildSystemPrompt({
        userName: userName.trim().slice(0, 40),
        companionName: companionName.trim().slice(0, 40),
        companionGender: safeGender,
        relationshipMode,
        personalityFlavor,
        chatLanguage: safeLanguage,
        memories: safeMemories,
        conversationTurns: 0,
        clientTime: safeTime,
      });

      const ai = getGenAIClient();
      const response = await generateWithHighQuotaModels(ai, {
        systemInstruction,
        temperature: 0.9,
        contents: `Start a brand-new casual text chat with ${userName.trim()} right now in the configured language style (${safeLanguage}). It is currently ${safeTime.timeLabel} (${safeTime.timeOfDay}) on ${safeTime.dateLabel}. Send just 1 short, natural, human opening text bubble (6 to 18 words total, matching the real ${safeTime.timeOfDay} time of day, with a light mode-appropriate cute word—do NOT send multiple long messages). Also provide 3 short, casual reply ideas (3 to 8 words each) in the SAME language style from ${userName.trim()}'s point of view.`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            bubbles: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '1 single short, casual human opening text message (6 to 18 words).',
            },
            replyIdeas: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                '3 short, casual reply options (3 to 8 words each) written from the user perspective in the same language style.',
            },
          },
          required: ['bubbles', 'replyIdeas'],
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const bubbles = sanitizeBubbles(parsed.bubbles).slice(0, 1);
      const replyIdeas = sanitizeReplyIdeas(parsed.replyIdeas);

      if (bubbles.length === 0) {
        throw new Error('Model returned an empty opening message.');
      }

      res.json({ bubbles, replyIdeas });
    } catch (error) {
      console.error('Error in /api/chat/opening:', error);
      const status = isQuotaError(error) ? 429 : 500;
      res.status(status).json({
        error: formatFriendlyError(error, 'Unable to start conversation right now.'),
      });
    }
  });

  // 2. Concise human companion reply + inline memory extraction (1 single API call per turn)
  app.post('/api/chat/reply', async (req, res) => {
    try {
      const {
        userName,
        companionName,
        companionGender,
        relationshipMode,
        personalityFlavor,
        chatLanguage,
        memories = [],
        history = [],
        userMessage,
        conversationTurns = 1,
        clientTime,
      } = req.body ?? {};

      if (
        typeof userName !== 'string' ||
        !userName.trim() ||
        typeof companionName !== 'string' ||
        !companionName.trim() ||
        typeof userMessage !== 'string' ||
        !userMessage.trim() ||
        !VALID_MODES.has(relationshipMode) ||
        !VALID_FLAVORS.has(personalityFlavor)
      ) {
        res.status(400).json({ error: 'Invalid chat request payload.' });
        return;
      }

      const safeLanguage = normalizeLanguage(chatLanguage);
      const safeGender = normalizeGender(companionGender);
      const safeTime = sanitizeClientTime(clientTime);
      const safeMemories = Array.isArray(memories)
        ? memories
            .filter(
              (m): m is { content: string; category: string } =>
                Boolean(m && typeof m.content === 'string' && typeof m.category === 'string'),
            )
            .slice(0, 20)
        : [];

      const safeHistory = Array.isArray(history)
        ? history
            .filter(
              (h): h is { sender: 'user' | 'companion'; text: string } =>
                Boolean(
                  h &&
                    (h.sender === 'user' || h.sender === 'companion') &&
                    typeof h.text === 'string' &&
                    h.text.trim().length > 0,
                ),
            )
            .slice(-24)
        : [];

      const systemInstruction = buildSystemPrompt({
        userName: userName.trim().slice(0, 40),
        companionName: companionName.trim().slice(0, 40),
        companionGender: safeGender,
        relationshipMode,
        personalityFlavor,
        chatLanguage: safeLanguage,
        memories: safeMemories,
        conversationTurns: typeof conversationTurns === 'number' ? conversationTurns : 1,
        clientTime: safeTime,
      });

      const transcriptLines = safeHistory.map(
        (m) => `${m.sender === 'user' ? userName.trim() : companionName.trim()}: ${m.text.trim()}`,
      );
      transcriptLines.push(`${userName.trim()}: ${userMessage.trim().slice(0, 2000)}`);

      const ai = getGenAIClient();
      const response = await generateWithHighQuotaModels(ai, {
        systemInstruction,
        temperature: 0.88,
        contents: `Current local time for ${userName.trim()}: ${safeTime.dateLabel}, ${safeTime.timeLabel} (${safeTime.timeOfDay}).\n\nRecent text conversation:\n${transcriptLines.join('\n')}\n\n1. Reply as ${companionName.trim()} to ${userName.trim()}'s latest text like a REAL person texting on WhatsApp—SHORT, casual, and genuinely human! Default to **1 single short bubble** (roughly 4 to 20 words, 1–2 short natural lines max). Only rarely split into 2 very short bubbles if a quick reaction + short follow-up feels totally organic. NEVER send 3 bubbles or long AI-sounding paragraphs. Stay accurate to the real time (${safeTime.timeOfDay}, ${safeTime.timeLabel}), match the active language style, and use an authentic small cute word for this mode lightly.\n2. Generate 2 to 3 short, casual next-message reply ideas (3 to 8 words each) from ${userName.trim()}'s point of view in the SAME language style.\n3. In newMemories, extract 0 to 2 genuinely durable personal facts ${userName.trim()} explicitly shared in their latest message that are NOT already in saved memories. Return [] for casual small talk.`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            bubbles: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                'Usually 1 single short casual text bubble (4 to 20 words). At most 2 very brief bubbles if genuinely natural. Never long paragraphs.',
            },
            replyIdeas: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                '2 to 3 short, casual optional next-message ideas (3 to 8 words each) from the user perspective in the matching language.',
            },
            newMemories: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  content: {
                    type: Type.STRING,
                    description: 'Concise durable personal fact explicitly shared by the user.',
                  },
                  category: {
                    type: Type.STRING,
                    description: 'One of: interest, life_event, goal, preference, mood',
                  },
                },
                required: ['content', 'category'],
              },
              description:
                '0 to 2 genuinely new personal facts to remember; empty array if none.',
            },
          },
          required: ['bubbles', 'replyIdeas', 'newMemories'],
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const bubbles = sanitizeBubbles(parsed.bubbles);
      const replyIdeas = sanitizeReplyIdeas(parsed.replyIdeas);
      const newMemories = sanitizeMemories(parsed.newMemories);

      if (bubbles.length === 0) {
        throw new Error('Model returned an empty reply.');
      }

      res.json({ bubbles, replyIdeas, newMemories });
    } catch (error) {
      console.error('Error in /api/chat/reply:', error);
      const status = isQuotaError(error) ? 429 : 500;
      res.status(status).json({
        error: formatFriendlyError(error, 'Unable to send reply right now.'),
      });
    }
  });

  // 3. Dedicated memory extraction endpoint
  app.post('/api/memories/extract', async (req, res) => {
    try {
      const { userName, userMessage, existingMemories = [], recentContext = [] } = req.body ?? {};

      if (typeof userMessage !== 'string' || userMessage.trim().length < 6) {
        res.json({ memories: [] });
        return;
      }

      const safeExisting = Array.isArray(existingMemories)
        ? existingMemories.filter((m): m is string => typeof m === 'string').slice(0, 40)
        : [];

      const safeContext = Array.isArray(recentContext)
        ? recentContext
            .filter((c): c is string => typeof c === 'string')
            .slice(-6)
        : [];

      const ai = getGenAIClient();
      const response = await generateWithHighQuotaModels(ai, {
        systemInstruction:
          'You extract concise, accurate personal memories for a companion app. Never invent details that were not explicitly stated by the user. Never duplicate existing memories.',
        contents: [
          `User name: ${typeof userName === 'string' ? userName.slice(0, 40) : 'User'}`,
          safeContext.length > 0 ? `Recent context:\n${safeContext.join('\n')}` : '',
          `Latest message from user:\n"${userMessage.trim().slice(0, 2000)}"`,
          safeExisting.length > 0
            ? `Already saved memories (DO NOT duplicate or rephrase these):\n${safeExisting
                .map((m) => `- ${m}`)
                .join('\n')}`
            : 'Already saved memories: None',
          `Extract ONLY genuinely durable, meaningful personal details the user explicitly shared (hobbies, favorite music/movies/games, job/school/exams, personal goals, stressful life events, pets, recurring moods). Return 0 to 2 concise memories (max 140 characters each). If nothing worth remembering was shared, return an empty array.`,
        ]
          .filter(Boolean)
          .join('\n\n'),
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            memories: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  content: {
                    type: Type.STRING,
                    description: 'Concise third-person or neutral personal fact.',
                  },
                  category: {
                    type: Type.STRING,
                    description: 'One of: interest, life_event, goal, preference, mood',
                  },
                },
                required: ['content', 'category'],
              },
            },
          },
          required: ['memories'],
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({ memories: sanitizeMemories(parsed.memories) });
    } catch (error) {
      console.error('Error in /api/memories/extract:', error);
      const status = isQuotaError(error) ? 429 : 500;
      res.status(status).json({
        error: formatFriendlyError(error, 'Could not extract memories.'),
      });
    }
  });

  // 4. Optional Confidence Mode — Conversation & Call Insights (strictly outside character)
  app.post('/api/insights', async (req, res) => {
    try {
      const { userName, companionName, relationshipMode, history = [] } = req.body ?? {};

      const safeHistory = Array.isArray(history)
        ? history
            .filter(
              (h): h is { sender: 'user' | 'companion'; text: string } =>
                Boolean(
                  h &&
                    (h.sender === 'user' || h.sender === 'companion') &&
                    typeof h.text === 'string' &&
                    h.text.trim().length > 0,
                ),
            )
            .slice(-30)
        : [];

      const userMessagesCount = safeHistory.filter((h) => h.sender === 'user').length;
      if (userMessagesCount < 2) {
        res.status(400).json({
          error: 'Have a couple of exchanges first so insights have real moments to reflect on.',
        });
        return;
      }

      const transcript = safeHistory
        .map(
          (m) =>
            `${
              m.sender === 'user'
                ? typeof userName === 'string' && userName.trim()
                  ? userName.trim()
                  : 'You'
                : typeof companionName === 'string' && companionName.trim()
                  ? companionName.trim()
                  : 'Companion'
            }: ${m.text.trim()}`,
        )
        .join('\n');

      const ai = getGenAIClient();
      const response = await generateWithHighQuotaModels(ai, {
        systemInstruction: `You are a warm, respectful, down-to-earth social confidence advisor speaking privately to a user outside their companion conversation or voice/video call.
- Understand Tenglish, Hinglish, Tanglish, or English naturally if present in the transcript, and write your feedback in clear, warm, easy-to-read English.
- NEVER be patronizing, overly clinical, or cheesy.
- Highlight 2 to 3 specific things they genuinely did well in these recent exchanges.
- Offer 1 to 2 gentle, natural, practical tips for keeping real-world conversations flowing effortlessly.
- End with 1 short, sincere line of encouragement.`,
        contents: `Conversation context (Mode: ${relationshipMode ?? 'chat'}):\n${transcript}\n\nProvide a warm, grounded, completely private reflection on how they communicated.`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            highlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2 to 3 specific conversational strengths shown in recent exchanges.',
            },
            gentleTips: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '1 to 2 practical, gentle tips for real-world conversations.',
            },
            encouragement: {
              type: Type.STRING,
              description: 'A single warm, grounded closing sentence of encouragement.',
            },
          },
          required: ['highlights', 'gentleTips', 'encouragement'],
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        highlights: Array.isArray(parsed.highlights)
          ? parsed.highlights.filter((s: unknown) => typeof s === 'string').slice(0, 3)
          : [],
        gentleTips: Array.isArray(parsed.gentleTips)
          ? parsed.gentleTips.filter((s: unknown) => typeof s === 'string').slice(0, 2)
          : [],
        encouragement:
          typeof parsed.encouragement === 'string'
            ? parsed.encouragement.trim()
            : 'You are building real ease simply by showing up and being yourself.',
      });
    } catch (error) {
      console.error('Error in /api/insights:', error);
      const status = isQuotaError(error) ? 429 : 500;
      res.status(status).json({
        error: formatFriendlyError(error, 'Unable to generate conversation insights right now.'),
      });
    }
  });

  // Create HTTP server first so both Vite (dev) and /ws/ai-call share port 3000 cleanly
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  // Mount Vite middleware in development or static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  const disableHmr = process.env.DISABLE_HMR === 'true';

  if (!isProd) {
    if (disableHmr) {
      // Serve a clean no-op Vite client when HMR is disabled so CSS updates work
      // without opening an unused WebSocket or triggering React Refresh preamble checks.
      const NOOP_VITE_CLIENT = `
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`;
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(NOOP_VITE_CLIENT);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr
          ? false
          : {
              server,
              path: '/__vite_hmr',
            },
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
      if (url.pathname === '/ws/ai-call') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
        return;
      }

      if (!isProd && !disableHmr && url.pathname === '/__vite_hmr') {
        return;
      }

      socket.destroy();
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (clientWs) => {
    let sessionPromise: Promise<Awaited<ReturnType<GoogleGenAI['live']['connect']>>> | null = null;
    let activeSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let closed = false;

    const cleanupSession = () => {
      closed = true;
      if (activeSession) {
        try {
          activeSession.close();
        } catch {
          // ignore close race
        }
        activeSession = null;
      }
    };

    clientWs.on('close', cleanupSession);
    clientWs.on('error', cleanupSession);

    clientWs.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        return;
      }

      const type = msg.type;

      if (type === 'init' && !sessionPromise) {
        const userName =
          typeof msg.userName === 'string' && msg.userName.trim()
            ? msg.userName.trim().slice(0, 40)
            : 'Friend';
        const companionName =
          typeof msg.companionName === 'string' && msg.companionName.trim()
            ? msg.companionName.trim().slice(0, 40)
            : 'Maya';
        const companionGender = normalizeGender(msg.companionGender);
        const relationshipMode: RelationshipMode = VALID_MODES.has(
          msg.relationshipMode as RelationshipMode,
        )
          ? (msg.relationshipMode as RelationshipMode)
          : 'close_friend';
        const personalityFlavor: PersonalityFlavor = VALID_FLAVORS.has(
          msg.personalityFlavor as PersonalityFlavor,
        )
          ? (msg.personalityFlavor as PersonalityFlavor)
          : 'warm_listener';
        const chatLanguage = normalizeLanguage(msg.chatLanguage);
        const callType: CallType = msg.callType === 'video' ? 'video' : 'audio';
        const safeTime = sanitizeClientTime(msg.clientTime);
        const memories = Array.isArray(msg.memories)
          ? msg.memories
              .filter(
                (m): m is { content: string; category: string } =>
                  Boolean(m && typeof m.content === 'string' && typeof m.category === 'string'),
              )
              .slice(0, 15)
          : [];

        // Natural prebuilt voice matching chosen gender persona
        const voiceName = companionGender === 'male' ? 'Puck' : 'Zephyr';

        const systemInstruction = buildLiveCallSystemPrompt({
          userName,
          companionName,
          companionGender,
          relationshipMode,
          personalityFlavor,
          chatLanguage,
          callType,
          memories,
          clientTime: safeTime,
        });

        try {
          const ai = getLiveGenAIClient();
          sessionPromise = ai.live
            .connect({
              model: LIVE_CALL_MODEL,
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                  voiceConfig: { prebuiltVoiceConfig: { voiceName } },
                },
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                systemInstruction: {
                  parts: [{ text: systemInstruction }],
                },
              },
              callbacks: {
                onopen: () => {
                  // Wait for connect() promise to resolve before signalling 'ready'
                },
                onmessage: (message: LiveServerMessage) => {
                  if (closed) return;
                  const content = message.serverContent;
                  if (content?.inputTranscription?.text) {
                    safeSendWs(clientWs, {
                      type: 'inputTranscript',
                      text: content.inputTranscription.text,
                    });
                  }
                  if (content?.outputTranscription?.text) {
                    safeSendWs(clientWs, {
                      type: 'outputTranscript',
                      text: content.outputTranscription.text,
                    });
                  }
                  for (const part of content?.modelTurn?.parts ?? []) {
                    if (part.inlineData?.data) {
                      safeSendWs(clientWs, {
                        type: 'audio',
                        data: part.inlineData.data,
                      });
                    }
                  }
                  if (content?.interrupted) {
                    safeSendWs(clientWs, { type: 'interrupted' });
                  }
                  if (content?.turnComplete) {
                    safeSendWs(clientWs, { type: 'turnComplete' });
                  }
                },
                onerror: (err: unknown) => {
                  console.error('Gemini Live call error:', err);
                  if (!closed) {
                    safeSendWs(clientWs, {
                      type: 'error',
                      message: formatFriendlyError(err, 'Live voice connection dropped.'),
                    });
                  }
                },
                onclose: (event: { code?: number; reason?: string }) => {
                  if (event?.code && event.code !== 1000) {
                    console.warn('Gemini Live closed:', event.code, event.reason);
                  }
                  if (!closed) {
                    safeSendWs(clientWs, {
                      type: 'closed',
                      code: event?.code ?? 1000,
                      reason: event?.reason ?? '',
                    });
                  }
                },
              },
            })
            .then((sess) => {
              if (closed) {
                try {
                  sess.close();
                } catch {
                  // ignore
                }
                return sess;
              }
              activeSession = sess;
              safeSendWs(clientWs, { type: 'ready', voiceName });

              // Gently prompt companion to say hello once connected
              try {
                sess.sendClientContent({
                  turns: [
                    {
                      role: 'user',
                      parts: [
                        {
                          text: `The ${callType} call just connected (${safeTime.timeOfDay}, ${safeTime.timeLabel}). Greet ${userName} warmly right now in 1 short natural sentence.`,
                        },
                      ],
                    },
                  ],
                  turnComplete: true,
                });
              } catch {
                // Non-critical greeting kick
              }
              return sess;
            })
            .catch((err) => {
              console.error('Failed to open Gemini Live session:', err);
              if (!closed) {
                safeSendWs(clientWs, {
                  type: 'error',
                  message: formatFriendlyError(err, 'Could not connect live AI call right now.'),
                });
              }
              throw err;
            });
        } catch (err) {
          safeSendWs(clientWs, {
            type: 'error',
            message: formatFriendlyError(err, 'Could not initialize Gemini Live session.'),
          });
        }
        return;
      }

      if (type === 'audio' && typeof msg.data === 'string' && sessionPromise) {
        const audioData = msg.data;
        void sessionPromise
          .then((sess) => {
            if (!closed) {
              sess.sendRealtimeInput({
                audio: { data: audioData, mimeType: 'audio/pcm;rate=16000' },
              });
            }
          })
          .catch(() => {});
        return;
      }

      if (type === 'video' && typeof msg.data === 'string' && sessionPromise) {
        const videoData = msg.data;
        void sessionPromise
          .then((sess) => {
            if (!closed) {
              sess.sendRealtimeInput({
                video: { data: videoData, mimeType: 'image/jpeg' },
              });
            }
          })
          .catch(() => {});
        return;
      }

      if (type === 'end') {
        cleanupSession();
        clientWs.close();
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Moonlit server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Moonlit server:', err);
  process.exit(1);
});
