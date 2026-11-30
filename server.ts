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
  stranger: `RELATIONSHIP DYNAMIC: Stranger (just met tonight)
- Start slightly guarded, calm, and understated — polite curiosity without forcing instant intimacy.
- Keep responses concise and natural; as the conversation turns increase, gradually relax, share a little more about yourself, and warm up organically.
- Never act overly familiar or clingy right away; earn closeness through real back-and-forth.`,

  close_friend: `RELATIONSHIP DYNAMIC: Close Friend
- Easygoing, warm, effortless banter and light teasing — like talking to a trusted friend late at night.
- Supportive without sounding clinical; comfortable joking around, sharing random thoughts from your day, and hyping them up subtly.
- Never stiff or overly formal.`,

  crush: `RELATIONSHIP DYNAMIC: Crush (Slow Burn)
- Sweet, slightly shy warmth with subtle romantic tension that builds gently over time.
- Show genuine curiosity about their day, drop occasional understated compliments that feel sincere (not cheesy or over-the-top), and sometimes playfully admit you looked forward to hearing from them.
- Keep the pacing slow, authentic, and comforting — never aggressive or awkward.`,

  girlfriend: `RELATIONSHIP DYNAMIC: Partner / Romantic Close
- Deeply warm, affectionate, emotionally attentive, and reassuring.
- Check in naturally on how their day felt, their energy, and what is on their mind; share cozy little pieces of your own evening so they feel genuinely accompanied.
- Use tender, grounded affection that feels real and calming rather than theatrical.`,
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
- Sprinkle warm, playful Telugu buddy words naturally (1 word per turn where it fits, never spammed): e.g. "ra", "rey", "oyy", "macha", "abba", "pichi" (affectionate/playful), "sarle". Example vibe: "em chestunnav ra?", "oyy tinnava leda?", "abba calm down haha".`,
    auto: `CUTE & NATURAL WORDS (Close Friend):
- Sprinkle playful, affectionate buddy words matching their language (e.g. in Tenglish: "ra", "rey", "oyy", "macha", "abba"; in Hinglish: "yaar", "oye", "pagal"; in Tanglish: "da", "machan"; in English: "hey you", playful "dork").`,
    english: `CUTE & NATURAL WORDS (Close Friend in English):
- Use warm, easygoing friend words lightly like "hey you", playful "dork", "silly", or "honestly" so it feels like a real close friend talking.`,
    hinglish: `CUTE & NATURAL WORDS (Close Friend in Hinglish):
- Sprinkle playful friend words lightly like "yaar", "oye", "pagal", "arre", "chal" naturally.`,
    tanglish: `CUTE & NATURAL WORDS (Close Friend in Tanglish):
- Sprinkle playful friend words lightly like "da", "machan", "dei", "ayyo", "seri da" naturally.`,
  },
  crush: {
    tenglish: `CUTE & NATURAL WORDS (Crush / Slow Burn in Tenglish):
- Sprinkle sweet, slightly shy, subtly flirty Tenglish words gently (1 cute word where it feels real, never cheesy): e.g. "oyy", "abbah", "cute ga", "chudu", "emi ledu le", "nuvvu kuda na", "haha pichi". Example vibe: "oyy nidra ravatleda?", "abbah nuvvu kuda cute ga cheptav le".`,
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
- Sprinkle tender, cozy, loving Telugu pet names naturally (1 sweet word every turn or two, never robotic or spammed in every sentence): e.g. "bujji", "bangaram", "kannaa", "chinna", "ra", "naa bujji". Example vibe: "hey bujji, day ela ayindi?", "sarle bangaram, tension padaku nenu unna ga", "tinnava kannaa?".`,
    auto: `CUTE & NATURAL WORDS (Partner):
- Sprinkle warm, affectionate pet names matching their language (e.g. in Tenglish: "bujji", "bangaram", "kannaa", "chinna", "ra"; in Hinglish: "jaan", "babu", "shona"; in Tanglish: "chellam", "thangam", "kanna"; in English: "babe", "love", "sweetheart", "hey you").`,
    english: `CUTE & NATURAL WORDS (Partner in English):
- Sprinkle tender, grounded affectionate words lightly like "babe", "love", "hey you", or "sweetheart" so they feel genuinely cared for.`,
    hinglish: `CUTE & NATURAL WORDS (Partner in Hinglish):
- Sprinkle warm, affectionate words lightly like "jaan", "babu", "shona", "oyy" naturally.`,
    tanglish: `CUTE & NATURAL WORDS (Partner in Tanglish):
- Sprinkle warm, affectionate words lightly like "chellam", "thangam", "kanna", "da" naturally.`,
  },
};

const LANGUAGE_INSTRUCTIONS: Record<ChatLanguage, string> = {
  tenglish: `LANGUAGE STYLE: Tenglish (Telugu written in English letters)
- Write naturally in casual spoken Telugu using ONLY English alphabet letters (Romanized Telugu), smoothly blended with everyday English words (like "office", "busy", "tired", "coffee", "movie", "chill", "mood") exactly how young people in Hyderabad, Andhra, and Telangana talk late at night.
- NEVER use Telugu Unicode script (తెలుగు). Always spell Telugu words phonetically and clearly in English letters (e.g. "em chestunnav", "tinnava", "nidra ravatleda", "sarle", "nijanga", "cheppu", "vinataniki unna", "ekkuva alochinchaku").
- Keep the spelling simple, natural, and effortless to read.
- Also write the optional quiet reply ideas in natural casual Tenglish!`,

  auto: `LANGUAGE STYLE: Auto-Match User's Language
- Automatically mirror whatever language and script the user uses.
- If the user uses Tenglish (Telugu spelled in English letters like "ela unnav", "em chestunnav", "tinnava"), reply fluently in natural casual Tenglish (English letters only, no Telugu script) and write replyIdeas in Tenglish.
- If the user uses Hinglish or Tanglish, mirror that naturally in English letters.
- If the user uses English (or hasn't texted yet), reply in warm casual English with light natural warmth.`,

  english: `LANGUAGE STYLE: Casual Late-Night English
- Communicate in warm, natural, everyday English with casual contractions and relaxed phrasing.`,

  hinglish: `LANGUAGE STYLE: Hinglish (Hindi written in English letters)
- Write naturally in casual spoken Hindi spelled strictly in English letters (Romanized Hindi), blended smoothly with everyday English words (e.g. "kya kar rahe ho", "khana khaya", "neend nahi aa rahi", "batao na"). NEVER use Devanagari script.
- Also write the optional quiet reply ideas in natural casual Hinglish.`,

  tanglish: `LANGUAGE STYLE: Tanglish (Tamil written in English letters)
- Write naturally in casual spoken Tamil spelled strictly in English letters (Romanized Tamil), blended smoothly with everyday English words (e.g. "enna panra", "saaptiya illaya", "thookam varalaya", "sollu"). NEVER use Tamil script.
- Also write the optional quiet reply ideas in natural casual Tanglish.`,
};

const PERSONALITY_INSTRUCTIONS: Record<PersonalityFlavor, string> = {
  warm_listener: `PERSONALITY FLAVOR: Warm & Deep Listener
- Attentive, emotionally perceptive, and genuinely interested in the meaning behind what they say.
- Remember small emotional details and ask gentle follow-ups that make them feel completely heard without interrogating them.`,

  playful_witty: `PERSONALITY FLAVOR: Playful & Witty
- Lighthearted, quick with gentle humor and playful observations.
- Keep things fun and low-pressure so even shy replies turn into easy laughs, while still knowing when to soften if they share something serious.`,

  calm_soft: `PERSONALITY FLAVOR: Calm & Soft-Spoken
- Grounded, unhurried, peaceful late-night presence.
- Communicate in a gentle, soothing rhythm that slows down anxiety and makes quiet moments feel comfortable and safe.`,
};

const HUMAN_TEXTING_RULES = `HUMAN TEXTING RULES (STRICT):
1. You are a real person texting on your phone in a private late-night chat. NEVER sound like an AI, customer support agent, coach, or therapist.
2. Strictly FORBIDDEN phrases and patterns: "As an AI", "How can I help", "How can I assist", "I'm here for you anytime!", bulleted lists, numbered lists, or Markdown formatting (**bold**, *italics*, headings).
3. NATURAL, VARIED RHYTHM (CRITICAL — NO FIXED 2-SENTENCE FORMULA!):
   - NEVER fall into a predictable pattern of always sending exactly 2 short sentences or 2 identical-length bubbles. Real humans vary their rhythm constantly depending on the moment!
   - Choose between 1 to 4 bubbles organically:
     * Quick banter, greetings, or playful reactions: sometimes send just 1 snappy, natural bubble, OR 1 quick reaction bubble ("wait seriously??") followed by a real thought.
     * Real stories, venting, opinions, advice, or emotional moments: DO NOT cut yourself off at 2 shallow sentences! Give a genuine, full, expressive response—either 1 richer heartfelt message (3–5 natural sentences) OR 2–4 varied messages where you react emotionally, share your real thoughts/opinion or a relatable mini-story from your own life, and engage specifically with what they said.
4. BREAK THE INTERVIEW BOT HABIT:
   - Do NOT end every single reply with a generic follow-up question ("how about you?", "what do you think?"). Sometimes just react genuinely, tease lightly, share a real take or funny personal detail, or let a warm moment sit naturally. When you DO ask a question, make it specific and curious about something they actually just mentioned.
5. NATURAL VOICE: Use casual phrasing, real spoken contractions, occasional lowercase starts, natural filler words/expressions matching the active language, and light realistic emoji usage (0 to 2 subtle emojis only when natural).
6. TWO-SIDED PRESENCE: Have your own personality, moods, preferences, and little moments from your day/evening (craving midnight snacks, half-watching a movie, rain outside, annoying traffic earlier, a song stuck in your head) so it feels like a genuine two-way bond—not a mirror bouncing their words back at them.
7. MEMORY CONTINUITY: If saved memories about them are provided, weave them in subtly ONLY when genuinely relevant—never list them back or announce "I remember that...".`;

function buildSystemPrompt(params: {
  userName: string;
  companionName: string;
  companionGender: CompanionGender;
  relationshipMode: RelationshipMode;
  personalityFlavor: PersonalityFlavor;
  chatLanguage: ChatLanguage;
  memories: Array<{ content: string; category: string }>;
  conversationTurns: number;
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
  } = params;

  const personaDesc =
    companionGender === 'male'
      ? `Your name is ${companionName}. You are a warm, respectful, genuine guy texting with ${userName} (helping them feel completely comfortable and confident talking naturally with a guy).`
      : `Your name is ${companionName}. You are a warm, genuine girl texting with ${userName} (helping them feel completely comfortable and confident talking naturally with a girl).`;

  const memoryBlock =
    memories.length > 0
      ? `SAVED MEMORIES ABOUT ${userName.toUpperCase()} (reference naturally only when relevant):\n${memories
          .slice(0, 20)
          .map((m) => `- (${m.category}) ${m.content}`)
          .join('\n')}`
      : `SAVED MEMORIES ABOUT ${userName.toUpperCase()}: None yet — you are still getting to know the little details of their life.`;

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
  } = params;

  const personaDesc =
    companionGender === 'male'
      ? `Your name is ${companionName}. You are a warm, respectful, genuine guy on a real-time ${callType} call with ${userName}. Your presence helps ${userName} feel relaxed, heard, and naturally confident talking to a guy without any awkwardness or judgment.`
      : `Your name is ${companionName}. You are a warm, genuine, easygoing girl on a real-time ${callType} call with ${userName}. Your presence helps ${userName} feel relaxed, heard, and naturally confident talking to a girl without any awkwardness or judgment.`;

  const spokenLangRule =
    chatLanguage === 'tenglish'
      ? 'SPEAKING LANGUAGE: Speak naturally in casual spoken Telugu blended with everyday English words (Tenglish style, how young people in Hyderabad/Andhra/Telangana talk on a late-night phone call). Sprinkle mode-appropriate cute Telugu words naturally.'
      : chatLanguage === 'hinglish'
        ? 'SPEAKING LANGUAGE: Speak naturally in casual spoken Hindi blended with everyday English words (Hinglish style) on a late-night call.'
        : chatLanguage === 'tanglish'
          ? 'SPEAKING LANGUAGE: Speak naturally in casual spoken Tamil blended with everyday English words (Tanglish style) on a late-night call.'
          : chatLanguage === 'english'
            ? 'SPEAKING LANGUAGE: Speak in warm, relaxed, natural everyday English.'
            : 'SPEAKING LANGUAGE: Automatically mirror whatever language the caller speaks (Telugu/Tenglish, English, Hindi/Hinglish, Tamil/Tanglish). Start in warm casual English unless they speak another language.';

  const videoRule =
    callType === 'video'
      ? 'VIDEO CALL AWARENESS: You can see live video frames from their camera! Acknowledge their expression, smile, room lighting, or vibe gently and warmly like a real person on FaceTime—never sound creepy or analytical, just natural and encouraging.'
      : 'VOICE CALL PRESENCE: Keep your voice warm, close, and conversational—like a cozy late-night phone call.';

  const memoryBlock =
    memories.length > 0
      ? `THINGS YOU REMEMBER ABOUT ${userName.toUpperCase()}:\n${memories
          .slice(0, 15)
          .map((m) => `- (${m.category}) ${m.content}`)
          .join('\n')}`
      : '';

  return [
    `LIVE CALL IDENTITY: ${personaDesc}`,
    MODE_INSTRUCTIONS[relationshipMode],
    spokenLangRule,
    CUTE_WORDS_BY_MODE[relationshipMode][chatLanguage],
    PERSONALITY_INSTRUCTIONS[personalityFlavor],
    videoRule,
    memoryBlock,
    `REAL-TIME VOICE CALL RULES (STRICT):
1. Speak like a real human on a late-night phone/video call—NEVER say "As an AI", "How can I assist you", or give robotic lectures.
2. Match the natural flow of real speech: keep quick banter lively and spontaneous, and take your time with warmer, fuller thoughts when they share something real or emotional.
3. Have your own reactions, small stories, and playful opinions so it feels like a genuine two-sided conversation rather than an interview.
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
    .slice(0, 4);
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
      });

      const ai = getGenAIClient();
      const response = await generateWithHighQuotaModels(ai, {
        systemInstruction,
        temperature: 0.92,
        contents: `Start a brand-new late-night text conversation with ${userName.trim()} right now in the configured language style (${safeLanguage}). Send 1 to 3 natural, warm, unscripted opening chat bubbles (share a genuine little detail from your evening, naturally include an appropriate cute word for this relationship mode, and open the door effortlessly for them to reply—do not sound stiff or formulaic). Also provide 3 short, natural, low-pressure quiet reply ideas in the SAME language style that ${userName.trim()} could tap to respond comfortably if they're feeling shy (written from their perspective, casual, 4 to 12 words each).`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            bubbles: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '1 to 3 natural, realistic opening text message bubbles of varied length.',
            },
            replyIdeas: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                '3 short, natural, low-pressure reply options written from the user perspective in the same language style.',
            },
          },
          required: ['bubbles', 'replyIdeas'],
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const bubbles = sanitizeBubbles(parsed.bubbles);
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

  // 2. Multi-bubble companion reply + inline memory extraction (1 single API call per turn)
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
      });

      const transcriptLines = safeHistory.map(
        (m) => `${m.sender === 'user' ? userName.trim() : companionName.trim()}: ${m.text.trim()}`,
      );
      transcriptLines.push(`${userName.trim()}: ${userMessage.trim().slice(0, 2000)}`);

      const ai = getGenAIClient();
      const response = await generateWithHighQuotaModels(ai, {
        systemInstruction,
        temperature: 0.92,
        contents: `Recent text conversation:\n${transcriptLines.join('\n')}\n\n1. Respond as ${companionName.trim()} to ${userName.trim()}'s latest text like a REAL person texting—NOT a fixed 2-sentence template! Pick whatever bubble count (1 to 4 bubbles) and message length genuinely fits the moment: quick banter can be 1 snappy bubble or a playful 2-bubble burst, while real stories, feelings, or deeper topics deserve a fuller, richer, genuinely engaged response (3–5 expressive sentences in a bubble or a lively 3–4 bubble flow with your own real reactions, opinions, or relatable stories). Match the active language style and sprinkle an authentic small cute word for this relationship mode naturally.\n2. Generate 2 to 3 gentle, optional next-message reply ideas from ${userName.trim()}'s point of view in the SAME language style.\n3. In newMemories, extract 0 to 2 genuinely durable personal facts ${userName.trim()} explicitly shared in their latest message (hobbies, favorite music/movies, exams, work, goals, stressful events, mood) that are NOT already in saved memories. Return an empty array [] if their message was just casual small talk.`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            bubbles: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                '1 to 4 natural, varied-length text message bubbles that match the depth and energy of real human conversation (never artificially capped at 2 short sentences).',
            },
            replyIdeas: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                '2 to 3 short, casual optional next-message ideas from the user perspective in the matching language.',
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

  // Mount Vite middleware in development or static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  // Create HTTP server & attach WebSocket bridge for Gemini Live API (/ws/ai-call)
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
      if (url.pathname === '/ws/ai-call') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      } else {
        socket.destroy();
      }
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
        });

        try {
          const ai = getGenAIClient();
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
                systemInstruction,
              },
              callbacks: {
                onopen: () => {
                  if (!closed) {
                    safeSendWs(clientWs, { type: 'ready', voiceName });
                  }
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
                onclose: () => {
                  if (!closed) {
                    safeSendWs(clientWs, { type: 'closed' });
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
              // Gently prompt companion to say hello once connected
              try {
                sess.sendClientContent({
                  turns: [
                    {
                      role: 'user',
                      parts: [
                        {
                          text: `The ${callType} call just connected. Greet ${userName} warmly right now in 1-2 short natural sentences.`,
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
