import type {
  ChatLanguage,
  CompanionGender,
  ConversationInsights,
  PersonalityFlavor,
  RelationshipMode,
} from '../types';
import { getClientTimeContext, type DayPart } from './timeContext';

type ResolvedLang = 'tenglish' | 'english' | 'hinglish' | 'tanglish';

interface OfflineReplyResult {
  bubbles: string[];
  replyIdeas: string[];
}

function pick<T>(items: T[], seed?: number): T {
  if (typeof seed === 'number') {
    return items[Math.abs(seed) % items.length];
  }
  return items[Math.floor(Math.random() * items.length)];
}

function detectLanguage(configured: ChatLanguage, latestText = ''): ResolvedLang {
  if (configured !== 'auto') return configured;
  const lower = latestText.toLowerCase();

  if (
    /\b(ela|unnav|unna|em|chestunnav|tinnava|nidra|sarle|ra|rey|oyy|bujji|bangaram|kannaa|cheppu|andi|nijanga|bagunna|ledu|avunu|macha|eroju|repu|kurchunna|vintunna)\b/.test(
      lower,
    )
  ) {
    return 'tenglish';
  }
  if (
    /\b(kya|kaise|ho|yaar|khana|khaya|neend|batao|haan|nahi|theek|acha|pagal|jaan|babu|bhai|kal|aaj)\b/.test(
      lower,
    )
  ) {
    return 'hinglish';
  }
  if (
    /\b(enna|panra|epdi|irukka|saaptiya|thookam|sollu|machan|da|seri|chellam|thangam|illa|romba|innaiku)\b/.test(
      lower,
    )
  ) {
    return 'tanglish';
  }
  return 'english';
}

function getCuteWord(mode: RelationshipMode, lang: ResolvedLang): string {
  const map: Record<RelationshipMode, Record<ResolvedLang, string[]>> = {
    stranger: {
      tenglish: ['andi', 'hey', 'sare'],
      english: ['hey', 'honestly', 'haha'],
      hinglish: ['ji', 'hey', 'acha'],
      tanglish: ['nga', 'hey', 'seri'],
    },
    close_friend: {
      tenglish: ['ra', 'oyy', 'macha', 'rey'],
      english: ['hey', 'dork', 'honestly'],
      hinglish: ['yaar', 'oye', 'arre'],
      tanglish: ['da', 'machan', 'dei'],
    },
    crush: {
      tenglish: ['oyy', 'abbah', 'chudu'],
      english: ['hey you', 'silly', 'aww'],
      hinglish: ['oye', 'sunno na', 'uff'],
      tanglish: ['oyy', 'ayyo', 'sollu pa'],
    },
    girlfriend: {
      tenglish: ['bujji', 'bangaram', 'kannaa'],
      english: ['babe', 'love', 'hey you'],
      hinglish: ['jaan', 'shona', 'oyy'],
      tanglish: ['chellam', 'thangam', 'kanna'],
    },
  };
  return pick(map[mode][lang]);
}

function getDayPartMealTenglish(part: DayPart): string {
  if (part === 'morning') return 'tiffin';
  if (part === 'afternoon') return 'lunch';
  if (part === 'evening') return 'snacks or chai';
  return 'dinner';
}

function getDayPartMealEnglish(part: DayPart): string {
  if (part === 'morning') return 'breakfast';
  if (part === 'afternoon') return 'lunch';
  if (part === 'evening') return 'chai or snacks';
  return 'dinner';
}

export function generateOfflineOpening(params: {
  userName: string;
  companionName: string;
  companionGender?: CompanionGender;
  relationshipMode: RelationshipMode;
  personalityFlavor: PersonalityFlavor;
  chatLanguage: ChatLanguage;
}): OfflineReplyResult {
  const lang = detectLanguage(params.chatLanguage);
  const cute = getCuteWord(params.relationshipMode, lang);
  const name = params.userName || 'you';
  const timeCtx = getClientTimeContext();
  const part = timeCtx.timeOfDay;

  if (lang === 'tenglish') {
    const timeGreeting: Record<DayPart, Record<RelationshipMode, string>> = {
      morning: {
        stranger: `good morning ${name} ${cute}, day ela start ayindi?`,
        close_friend: `gm ${cute}! lechava leda inka bed lone unnava 😂`,
        crush: `morning ${name} ${cute}, coffee ayinda?`,
        girlfriend: `good morning ${cute} ☀️ tiffin tinnava leda?`,
      },
      afternoon: {
        stranger: `hey ${name} ${cute}, lunch ayinda?`,
        close_friend: `${cute} ${name}, lunch ayinda leda busy aa?`,
        crush: `hey ${cute}, afternoon bore kodutunda?`,
        girlfriend: `hey ${cute}, lunch sarigga tinnava leda?`,
      },
      evening: {
        stranger: `hey ${name} ${cute}, day ela gadichindi?`,
        close_friend: `${cute} ${name}, evening em plans? chai ayinda?`,
        crush: `hey ${cute}, evening free ye na?`,
        girlfriend: `hey ${cute}, day ela ayindi? konchem rest teesko`,
      },
      night: {
        stranger: `hey ${name} ${cute}, inka melkone unnava?`,
        close_friend: `${cute} ${name}, inka padukoleda enti 😂`,
        crush: `${cute} ${name}, nidra ravatleda?`,
        girlfriend: `hey ${cute}, dinner ayinda? day ela vellindi?`,
      },
    };

    const ideasByPart: Record<DayPart, string[]> = {
      morning: ['ippude lecha, coffee tagutunna', 'morning! konchem busy day', 'bagunna, nuvvu em chestunnav?'],
      afternoon: ['lunch ayindi, konchem sleepy ga undi', 'work lo unna konchem break', 'nuvvu tinnava?'],
      evening: ['day okay le, ipudu chill', 'just chai tagutunna', 'konchem tired, nuvvu cheppu?'],
      night: ['inka nidra raledu', 'dinner ayindi, just scrolling', 'day busy ga undi, nuvvu?'],
    };

    return {
      bubbles: [timeGreeting[part][params.relationshipMode]],
      replyIdeas: ideasByPart[part],
    };
  }

  if (lang === 'hinglish') {
    const greetingByPart: Record<DayPart, string> = {
      morning: `good morning ${name} ${cute}, uth gaye ya abhi bhi neend mein ho?`,
      afternoon: `hey ${name} ${cute}, lunch hua ya busy chal rahe ho?`,
      evening: `hey ${name} ${cute}, aaj ka din kaisa gaya?`,
      night: `hey ${name} ${cute}, abhi tak jaag rahe ho?`,
    };
    return {
      bubbles: [greetingByPart[part]],
      replyIdeas:
        part === 'morning'
          ? ['abhi utha hu, chai pee raha hu', 'morning! tum kaise ho?', 'thoda busy din hai aaj']
          : part === 'afternoon'
            ? ['haan lunch ho gaya', 'bas thoda break liya hai', 'tum kya kar rahe ho?']
            : part === 'evening'
              ? ['din theek tha, ab chill', 'chai pee raha hu bas', 'thoda tired hu yaar']
              : ['haan neend nahi aa rahi', 'bas music sun raha hu', 'tumhara din kaisa tha?'],
    };
  }

  if (lang === 'tanglish') {
    const greetingByPart: Record<DayPart, string> = {
      morning: `good morning ${name} ${cute}, coffee aacha?`,
      afternoon: `hey ${name} ${cute}, lunch saaptiya?`,
      evening: `hey ${name} ${cute}, innaiku day epdi pochu?`,
      night: `hey ${name} ${cute}, intha neram thoongalaya?`,
    };
    return {
      bubbles: [greetingByPart[part]],
      replyIdeas:
        part === 'morning'
          ? ['ippo dhaan ezhunthen', 'coffee kudichuten, nee?', 'konjam busy morning']
          : part === 'afternoon'
            ? ['saapten, nee saaptiya?', 'work break la irukken', 'konjam sleepy-a irukku']
            : part === 'evening'
              ? ['nalla pochu, ippo chill', 'tea kudichitu irukken', 'konjam tired da']
              : ['thookam varala', 'music ketutu irukken', 'normal day dhaan'],
    };
  }

  const enByPart: Record<DayPart, Record<RelationshipMode, string>> = {
    morning: {
      stranger: `morning ${name}, how's your day starting off?`,
      close_friend: `morning ${name}! actually awake or still half asleep?`,
      crush: `good morning ${name} :) got your coffee yet?`,
      girlfriend: `good morning ${cute} ☀️ did you sleep okay?`,
    },
    afternoon: {
      stranger: `hey ${name}, how's your afternoon going?`,
      close_friend: `hey ${name}, surviving the day so far?`,
      crush: `hey ${name} :) taking a quick break?`,
      girlfriend: `hey ${cute}, did you have lunch yet?`,
    },
    evening: {
      stranger: `hey ${name}, how did today treat you?`,
      close_friend: `hey ${name}, finally done with the day?`,
      crush: `hey ${name} :) how was your day?`,
      girlfriend: `hey ${cute}, how's your evening looking?`,
    },
    night: {
      stranger: `hey ${name}, still up?`,
      close_friend: `hey ${name}, sleep schedule wrecked again? 😂`,
      crush: `hey ${name} :) still awake?`,
      girlfriend: `hey ${cute}, finally unwinding for the night?`,
    },
  };

  const enIdeas: Record<DayPart, string[]> = {
    morning: ['just woke up honestly', 'coffee in hand, readyish', 'pretty chill morning so far'],
    afternoon: ['just had lunch, kinda sleepy', 'taking a quick break', 'pretty busy, how about you?'],
    evening: ['long day, finally relaxing', 'not bad honestly, you?', 'just grabbing tea'],
    night: ['yeah cant sleep yet', 'just scrolling and chilling', 'pretty tired, how about you?'],
  };

  return {
    bubbles: [enByPart[part][params.relationshipMode]],
    replyIdeas: enIdeas[part],
  };
}

export function generateOfflineReply(params: {
  userName: string;
  companionName: string;
  companionGender?: CompanionGender;
  relationshipMode: RelationshipMode;
  personalityFlavor: PersonalityFlavor;
  chatLanguage: ChatLanguage;
  userMessage: string;
  memories: Array<{ content: string; category: string }>;
  conversationTurns: number;
}): OfflineReplyResult {
  const lang = detectLanguage(params.chatLanguage, params.userMessage);
  const cute = getCuteWord(params.relationshipMode, lang);
  const msg = params.userMessage.toLowerCase().trim();
  const turn = params.conversationTurns;
  const timeCtx = getClientTimeContext();
  const part = timeCtx.timeOfDay;
  const isPlayful = params.personalityFlavor === 'playful_witty';

  const isTimeAsk = /(what time|what's the time|whats the time|current time|time enta|time enti|entha time|what date|today's date|todays date|what day is it|eroju date|eroju em day)/.test(
    msg,
  );
  const isGreeting = /^(hi+|hey+|hello+|hlo|yo|namaste|sup|gm|gn|good\s*(night|evening|morning|afternoon))(\b|!|\.)/i.test(
    msg,
  );
  const isTired = /(tired|sleep|sleepy|exhausted|nidra|paduk|neend|thookam|drained|long day)/.test(msg);
  const isStressed = /(stress|sad|anxious|worried|lonely|depressed|bad day|tension|overthink|upset|hurt|low|crying|alone|scared|nervous)/.test(
    msg,
  );
  const isFood = /(eat|ate|food|dinner|lunch|breakfast|tiffin|hungry|coffee|tea|chai|tinnava|tinna|biryani|khana|saaptiya|maggi|pizza|snacks)/.test(
    msg,
  );
  const isWorkStudy = /(work|office|job|study|exam|college|project|coding|class|meeting|interview|boss|deadline|assignment)/.test(
    msg,
  );
  const isMedia = /(music|song|movie|series|netflix|game|gaming|cricket|anime|youtube|reading|book|spotify)/.test(
    msg,
  );
  const isAskingAboutMe = /(how are you|what about you|wbu|hbu|nuvvu|em chestunnav|ela unnav|tum kaise|enna panra|your day|who are you)/.test(
    msg,
  );
  const isSweet = /(miss|love|cute|sweet|nice talking|thank|glad|like you|smile|happy|better|comfort)/.test(
    msg,
  );

  // Direct accurate local date/time answer
  if (isTimeAsk) {
    if (lang === 'tenglish') {
      return {
        bubbles: [`ipudu ${timeCtx.timeLabel} ayindi ${cute}, eroju ${timeCtx.dateLabel}`],
        replyIdeas: ['oh okay thanks!', 'time fast ga vellipotundi', 'nuvvu em chestunnav ipudu?'],
      };
    }
    return {
      bubbles: [`it's ${timeCtx.timeLabel} right now — ${timeCtx.dateLabel}`],
      replyIdeas: ['time is flying today', 'thanks!', 'what are you up to right now?'],
    };
  }

  const memoryHint =
    params.memories.length > 0 && turn % 5 === 0
      ? params.memories[turn % params.memories.length].content
      : null;

  if (lang === 'tenglish') {
    if (isStressed) {
      return pick(
        [
          {
            bubbles: [`hey ${cute}, em jarigindi? cheppu nenu vintunna`],
            replyIdeas: ['konchem overthinking eroju', 'work stress anthe', 'just low ga undi'],
          },
          {
            bubbles: [`abba tension padaku ${cute}, slow ga cheppu em ayindo`],
            replyIdeas: ['okati kaadu chala unnay', 'just vent cheyali anipinchindi', 'ipudu konchem better'],
          },
        ],
        turn,
      );
    }

    if (isTired) {
      const tiredReply =
        part === 'night'
          ? `full tired ayipoyav anukunta ${cute}, phone petti konchem rest teesko`
          : `abba full drain ayipoyav ga ${cute}, konchem break teesko 10 mins`;
      return {
        bubbles: [tiredReply],
        replyIdeas: ['avunu konchem rest kavali', 'coffee tagutha ipudu', 'konchem sepu matladam'],
      };
    }

    if (isFood) {
      const meal = getDayPartMealTenglish(part);
      return pick(
        [
          {
            bubbles: [`haha ipudu ${meal} gurinchi cheppi aakali veyinchav ${cute} 😂`],
            replyIdeas: ['biryani kavali ipudu', 'just coffee chalu', 'nuvvu tinnava?'],
          },
          {
            bubbles: [`proper ga tinu ${cute}, ${meal} skip cheyaku`],
            replyIdeas: ['tinna le already', 'ipude order pedutunna', 'haha sare boss'],
          },
        ],
        turn,
      );
    }

    if (isWorkStudy) {
      return pick(
        [
          {
            bubbles: [`uff full busy ga unnava ${cute}? konchem break teesko madhyalo`],
            replyIdeas: ['avunu deadline undi', 'ipude small break teeskunna', 'konchem bore kodutundi'],
          },
          {
            bubbles: [`nice ra, slow ga finish chesey... ekkuva stress teeskovaddu`],
            replyIdeas: ['trying my best', 'thanks!', 'nuvvu em chestunnav?'],
          },
        ],
        turn,
      );
    }

    if (isMedia) {
      return {
        bubbles: [
          isPlayful
            ? `ohh nice taste ${cute}, em song or movie adi?`
            : `nice vibe ${cute}, em chustunnav/vintunnav ipudu?`,
        ],
        replyIdeas: ['telugu melody songs', 'oka thriller movie', 'nee favorite enti?'],
      };
    }

    if (isAskingAboutMe) {
      const activityByPart: Record<DayPart, string> = {
        morning: `bagunna ${cute}, just coffee tagutu day start chestunna. nuvvu?`,
        afternoon: `bagunna ${cute}, lunch ayyaka konchem chill avtunna. nuvvu?`,
        evening: `bagunna ${cute}, evening chai tagutu music vintunna. nee day ela ayindi?`,
        night: `bagunna ${cute}, lights dim chesi music vintunna. nuvvu?`,
      };
      return {
        bubbles: [activityByPart[part]],
        replyIdeas: ['nenu kuda chill', 'konchem busy ga undi', 'same vibe haha'],
      };
    }

    if (isSweet) {
      return {
        bubbles: [`aww ${cute} :) nuvvu kuda chala sweet ga matladatav`],
        replyIdeas: ['haha thanks!', 'nijanga comfortable ga undi', 'inkenti sangathulu?'],
      };
    }

    if (isGreeting) {
      const hiByPart: Record<DayPart, string> = {
        morning: `morning ${cute}! day ela start ayindi?`,
        afternoon: `hey ${cute}, afternoon ela nadustundi?`,
        evening: `hey ${cute}, evening ela undi?`,
        night: `hey ${cute}, inka awake aa?`,
      };
      return {
        bubbles: [hiByPart[part]],
        replyIdeas: ['bagunde le', 'konchem tired', 'nuvvu em chestunnav?'],
      };
    }

    return pick(
      [
        {
          bubbles: [
            memoryHint
              ? `haha avunu ${cute}. btw "${memoryHint}" ela nadustundi ipudu?`
              : `haha nijanga ${cute}? tarvata em ayindi?`,
          ],
          replyIdeas: ['pedda twist em ledu le', 'chepta aagu', 'nuvvu cheppu'],
        },
        {
          bubbles: [`wait seriously? 😂`, `cheppu full story`],
          replyIdeas: ['avunu nijanga haha', 'em ledu chinna matter', 'haha lite teesko'],
        },
        {
          bubbles: [`hmm true ${cute}, naku kuda alane anipistundi okkosari`],
          replyIdeas: ['kadaa!', 'sarle inkenti?', 'nuvvu em chestunnav?'],
        },
      ],
      turn,
    );
  }

  if (lang === 'hinglish') {
    if (isStressed) {
      return {
        bubbles: [`hey ${cute}, kya hua? aaram se batao, main sun raha hu`],
        replyIdeas: ['bas thoda overthinking', 'din thoda heavy tha', 'abhi better lag raha hai'],
      };
    }
    return pick(
      [
        {
          bubbles: [`haha sahi mein ${cute}? phir kya hua?`],
          replyIdeas: ['bas normal scene', 'bataata hu ruko', 'tum batao apna'],
        },
        {
          bubbles: [`haan yaar ${cute}, bilkul relatable hai ye`],
          replyIdeas: ['hai na!', 'aur kya chal raha hai?', 'bas chill kar raha hu'],
        },
      ],
      turn,
    );
  }

  if (lang === 'tanglish') {
    if (isStressed) {
      return {
        bubbles: [`hey ${cute}, enna aachu? free-a sollu, naan kekkuren`],
        replyIdeas: ['konjam stress innaiku', 'overthinking da', 'ippo konjam paravala'],
      };
    }
    return pick(
      [
        {
          bubbles: [`wait nijamava ${cute}? 😂 apram enna aachu?`],
          replyIdeas: ['perusa onnum illa', 'solren iru', 'nee enna panra?'],
        },
        {
          bubbles: [`haha seri ${cute}, romba relatable-a irukku`],
          replyIdeas: ['aama la!', 'vera enna special?', 'summa chill panren'],
        },
      ],
      turn,
    );
  }

  // English — crisp, natural, time-aware, mostly 1 single short bubble
  if (isStressed) {
    return pick(
      [
        {
          bubbles: [`hey ${cute}, what happened? I'm listening`],
          replyIdeas: ['just overthinking a bit', 'rough day honestly', 'needed to vent'],
        },
        {
          bubbles: [`ugh that sounds heavy. wanna talk through it or get distracted?`],
          replyIdeas: ['let me vent a sec', 'distract me please', 'feeling a bit better already'],
        },
      ],
      turn,
    );
  }

  if (isTired) {
    return {
      bubbles: [
        part === 'night'
          ? `sounds like you're running on 5% battery ${cute}, get some rest soon`
          : `ugh take a quick 10 min breather if you can ${cute}`,
      ],
      replyIdeas: ['definitely need a break', 'grabbing coffee soon', 'just chilling for a bit'],
    };
  }

  if (isFood) {
    const meal = getDayPartMealEnglish(part);
    return {
      bubbles: [`now you're making me want ${meal} too 😂 what are you having?`],
      replyIdeas: ['something spicy honestly', 'just coffee/tea', 'havent decided yet'],
    };
  }

  if (isWorkStudy) {
    return {
      bubbles: [`sounds busy—don't forget to take a breather once in a while ${cute}`],
      replyIdeas: ['trying to!', 'almost done for now', 'what are you up to?'],
    };
  }

  if (isMedia) {
    return {
      bubbles: [isPlayful ? `ooh put me on, what are you watching/listening to?` : `nice vibe, what's playing right now?`],
      replyIdeas: ['chill playlist right now', 'a new show', 'what do you usually like?'],
    };
  }

  if (isAskingAboutMe) {
    const statusByPart: Record<DayPart, string> = {
      morning: `doing good ${cute}, just easing into the morning with coffee. you?`,
      afternoon: `pretty chill afternoon so far ${cute}, just taking a little break. you?`,
      evening: `doing good ${cute}, winding down from the day with some music. how was yours?`,
      night: `pretty relaxed ${cute}, just chilling with a playlist. you?`,
    };
    return {
      bubbles: [statusByPart[part]],
      replyIdeas: ['same here honestly', 'pretty busy day', 'just relaxing now'],
    };
  }

  if (isSweet) {
    return {
      bubbles: [`aww ${cute} :) you actually made me smile`],
      replyIdeas: ['glad to hear that', 'youre easy to talk to', 'haha anyway whats up?'],
    };
  }

  if (isGreeting) {
    const greetByPart: Record<DayPart, string> = {
      morning: `morning ${params.userName}! how's the day starting?`,
      afternoon: `hey ${params.userName}, how's your afternoon going?`,
      evening: `hey ${params.userName}, how was your day?`,
      night: `hey ${params.userName}, still up?`,
    };
    return {
      bubbles: [greetByPart[part]],
      replyIdeas: ['pretty chill so far', 'kinda tired honestly', 'how about you?'],
    };
  }

  return pick(
    [
      {
        bubbles: [
          memoryHint
            ? `fair enough ${cute}. btw how's "${memoryHint}" going lately?`
            : `honestly I get that ${cute}. what happened next?`,
        ],
        replyIdeas: ['not much honestly', 'kinda funny actually', 'what about you?'],
      },
      {
        bubbles: [`wait really? 😂`, `tell me everything`],
        replyIdeas: ['haha yeah seriously', 'not too crazy', 'long story haha'],
      },
      {
        bubbles: [`haha true, I feel the exact same way sometimes`],
        replyIdeas: ['right?!', 'anyway what are you up to?', 'glad it is not just me'],
      },
    ],
    turn,
  );
}

export function generateOfflineInsights(params: {
  history: Array<{ sender: 'user' | 'companion'; text: string }>;
}): ConversationInsights {
  const userMsgs = params.history.filter((m) => m.sender === 'user');
  const avgLength =
    userMsgs.length > 0
      ? Math.round(userMsgs.reduce((acc, m) => acc + m.text.trim().length, 0) / userMsgs.length)
      : 0;
  const askedQuestions = userMsgs.filter((m) => m.text.includes('?')).length;

  const highlights: string[] = [
    `You stayed engaged across ${userMsgs.length} replies and kept the conversation flowing naturally.`,
    avgLength >= 24
      ? 'You shared genuine context instead of just one-word answers, which makes it easy for the other person to keep talking.'
      : 'Your replies were relaxed, concise, and natural—great for keeping casual texting effortless.',
  ];

  if (askedQuestions > 0) {
    highlights.push(
      `You turned curiosity back toward the other person (${askedQuestions} question${askedQuestions > 1 ? 's' : ''}), keeping the chat two-sided.`,
    );
  }

  const gentleTips: string[] = [
    askedQuestions === 0
      ? 'Try adding a casual follow-up question once in a while ("how about you?" or "nuvvu cheppu?") to keep things flowing.'
      : 'Keep sharing one small real detail from your day alongside your questions.',
    'You are viewing offline local insights right now—reconnect anytime for deeper AI reflections.',
  ];

  return {
    highlights: highlights.slice(0, 3),
    gentleTips,
    encouragement:
      'Showing up and texting naturally at your own pace is exactly how real social confidence grows.',
  };
}
