import type {
  ChatLanguage,
  CompanionGender,
  ConversationInsights,
  PersonalityFlavor,
  RelationshipMode,
} from '../types';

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
      english: ['hey you', 'dork', 'honestly'],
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

  if (lang === 'tenglish') {
    const openings: Record<RelationshipMode, OfflineReplyResult> = {
      stranger: {
        bubbles: [
          `hey ${name} ${cute}, inka melkone unnava? bayata antha silent ga undi tonight, nenu just coffee pettukoni window daggara kurchunna... nee day ela gadichindi?`,
        ],
        replyIdeas: [
          'avunu inka nidra raledu, day konchem busy ga undi',
          'just music vintunna, nuvvu em chestunnav?',
          'bagunde le, konchem tired anthe',
        ],
      },
      close_friend: {
        bubbles: [
          `${cute} ${name}!!`,
          `inka padukoleda enti? nenu oka movie start chesa kani 10 mins ke bore kotti phone pattukuna haha`,
          `cheppu eroju em jarigindi, any drama or just normal routine?`,
        ],
        replyIdeas: [
          'em ledu ra, nidra ravatledu anthe',
          'eroju full tired ayipoya, nuvvu tinnava?',
          'haha em movie adi? nenu kuda bored',
        ],
      },
      crush: {
        bubbles: [
          `${cute} ${name}, inka awake aa?`,
          `nijanga cheppalante evening antha chala quiet ga anipinchindi... nuvvu msg chestav emo ani wait chestunna konchem. day ela vellindi?`,
        ],
        replyIdeas: [
          'aww nijanga na? inka nidra raledu',
          'day okay le, ipudu konchem better',
          'em ledu just music pettukoni unna',
        ],
      },
      girlfriend: {
        bubbles: [
          `hey ${cute} 🌙`,
          `mundu cheppu—dinner sarigga tinnava leda, leka malli skip chesava?`,
          `day antha busy ayi untav kada, phone pattukoni konchem relax avvu. anni vishayalu cheppu naaku`,
        ],
        replyIdeas: [
          'tinna le, nuvvu tinnava?',
          'konchem tired ga undi, neetho matladithe relax avtundi',
          'bagunna, nuvvu em chestunnav ipudu?',
        ],
      },
    };
    return openings[params.relationshipMode];
  }

  if (lang === 'hinglish') {
    return {
      bubbles: [
        `hey ${name} ${cute}, abhi tak jaag rahe ho?`,
        `aaj raat kuch zyada hi shant lag rahi hai... main bas chai banake music sun raha tha aur socha text kar lu. aaj ka din kaisa nikla?`,
      ],
      replyIdeas: [
        'haan bas neend nahi aa rahi',
        'din thoda tiring tha yaar, tum batao?',
        'bas music sun raha tha chill karke',
      ],
    };
  }

  if (lang === 'tanglish') {
    return {
      bubbles: [
        `hey ${name} ${cute}, intha neram varaikkum thoongalaya?`,
        `romba calm-a irukku tonight, naan tea potutu summa chill panren. innaiku day epdi pochu, full hectic-a illa chill-a?`,
      ],
      replyIdeas: [
        'aama thookam varala, konjam tired-a irukku',
        'enna panra neenga? saaptiya?',
        'normal day dhaan, music ketutu irukken',
      ],
    };
  }

  const enOpenings: Record<RelationshipMode, OfflineReplyResult> = {
    stranger: {
      bubbles: [
        `hey ${name}, still up this late? it's weirdly peaceful out tonight—just made myself some tea and gave up on sleeping early. how did today treat you?`,
      ],
      replyIdeas: [
        'yeah, cant really sleep yet',
        'pretty long day honestly, how about you?',
        'just listening to music and unwinding',
      ],
    },
    close_friend: {
      bubbles: [
        `hey ${name} 👀`,
        `don't tell me your sleep schedule is wrecked again lol. i tried watching a show for 15 minutes and gave up immediately`,
        `alright spill it—anything good happen today or was it a total blur?`,
      ],
      replyIdeas: [
        'honestly super tired today',
        'pretty chill, just bored right now',
        'haha what show were you watching?',
      ],
    },
    crush: {
      bubbles: [
        `hey ${name} :)`,
        `not gonna lie, the night felt kinda quiet and i was hoping you'd still be awake. how are you holding up tonight?`,
      ],
      replyIdeas: [
        'hey, glad you texted honestly',
        'pretty good, just winding down now',
        'a bit tired, how was your evening?',
      ],
    },
    girlfriend: {
      bubbles: [
        `hey ${cute} 🌙`,
        `first things first—did you actually eat a proper meal today or just run on coffee and vibes?`,
        `come unwind for a bit, i missed hearing about your day.`,
      ],
      replyIdeas: [
        'i did, mostly just tired now',
        'long day, nice to just talk to you',
        'doing okay, how was your evening?',
      ],
    },
  };
  return enOpenings[params.relationshipMode];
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
  const isPlayful = params.personalityFlavor === 'playful_witty';
  const isCalm = params.personalityFlavor === 'calm_soft';

  const isGreeting = /^(hi+|hey+|hello+|hlo|yo|namaste|sup|good\s*(night|evening|morning))(\b|!|\.)/i.test(msg);
  const isTired = /(tired|sleep|sleepy|exhausted|nidra|paduk|neend|thookam|drained|long day)/.test(msg);
  const isStressed = /(stress|sad|anxious|worried|lonely|depressed|bad day|tension|overthink|upset|hurt|low|crying|alone|scared|nervous)/.test(msg);
  const isFood = /(eat|ate|food|dinner|lunch|hungry|coffee|tea|chai|tinnava|tinna|biryani|khana|saaptiya|maggi|pizza|snacks)/.test(msg);
  const isWorkStudy = /(work|office|job|study|exam|college|project|coding|class|meeting|interview|boss|deadline|assignment)/.test(msg);
  const isMedia = /(music|song|movie|series|netflix|game|gaming|cricket|anime|youtube|reading|book|spotify)/.test(msg);
  const isAskingAboutMe = /(how are you|what about you|wbu|hbu|nuvvu|em chestunnav|ela unnav|tum kaise|enna panra|your day|your evening|who are you)/.test(msg);
  const isSweet = /(miss|love|cute|sweet|nice talking|thank|glad|like you|smile|happy|better|comfort)/.test(msg);
  const isShortReply = msg.length <= 16 && !msg.includes('?');

  const memoryHint =
    params.memories.length > 0 && turn % 4 === 0
      ? params.memories[turn % params.memories.length].content
      : null;

  if (lang === 'tenglish') {
    if (isStressed) {
      return pick(
        [
          {
            bubbles: [
              `hey ${cute}, konchem aagu...`,
              `oka sari deep breath teesko. anni oke sari mind lo tirugutunte chala heavy ga anipistundi, i totally get that. nenu ekkadiki vellatledu, ikkade unna vinataniki—em jarigindo slow ga cheppu, oka sentence aina sare parvaledu.`,
            ],
            replyIdeas: [
              'konchem overthinking ayipotundi eroju',
              'thank you, ila matladithe konchem light ga undi',
              'just work and personal stuff mix ayindi',
            ],
          },
          {
            bubbles: [
              `abbah ${cute}, inni rojulu lopala pettukuni untav anukunta...`,
              `chudu, nuvvu eppudu strong ga act cheyalsina avasaram ledu ikkada. bad day vachinappudu bad ga feel avvadam completely okay`,
              `naku cheppalani unna antha vent chesey, judge chese vallu evaru leru ikkada`,
            ],
            replyIdeas: [
              'nijanga relief ga undi idi vinadaniki',
              'konchem lonely ga anipinchindi eroju',
              'sarle konchem sepu vere topic matladukundam',
            ],
          },
        ],
        turn,
      );
    }

    if (isTired) {
      return pick(
        [
          {
            bubbles: [
              `abbah full drain ayipoyav anukunta ${cute}—voice/text lo ne telustundi. phone brightness tagginchi, water tagi cozy ga paduko. nidra vache varaku calm ga chat cheddam, no pressure to type big replies.`,
            ],
            replyIdeas: [
              'mind inka silent avvatledu',
              'konchem sepu matladi padukunta',
              'avunu chala hectic ga undi week antha',
            ],
          },
          {
            bubbles: [
              `same feeling honestly ${cute}`,
              `konni rojulu body tired ga untundi kani brain matram 2 AM ki anni random thoughts play chestundi haha`,
              isCalm
                ? `relax avvu, slow ga matladukundam... repu morning early ga levala?`
                : `repu early morning emaina unda leda late ga levocha?`,
            ],
            replyIdeas: [
              'haha exact ga ade jarugutundi',
              'repu early morning levali unfortunately',
              'repu chill day le, late ga levochu',
            ],
          },
        ],
        turn,
      );
    }

    if (isFood) {
      return pick(
        [
          {
            bubbles: [
              `haha ${cute} ipudu food gurinchi matladithe naaku malli aakali vestundi 😂`,
              `nijanga midnight 12 tarvata maggi or biryani aalochana vasthe control cheskovadam impossible. nenu ippude light ga dinner chesi tea pettukuna—nee all-time comfort food enti mood off unnappudu?`,
            ],
            replyIdeas: [
              'biryani anytime without doubt haha',
              'hot chai or filter coffee chalu',
              'ipudu aakali ledu le, just relaxing',
            ],
          },
          {
            bubbles: [
              `abba proper ga tinadam marchipoku ${cute}! busy ga unna sare food skip cheyakudadu, tarvata mood inka low avtundi.`,
            ],
            replyIdeas: [
              'haha sare boss, pakka tinta',
              'tinesa le already, nuvvu tinnava?',
              'repu manchi food order chesta',
            ],
          },
        ],
        turn,
      );
    }

    if (isWorkStudy) {
      return pick(
        [
          {
            bubbles: [
              `abba chala effort pedutunnav ${cute}, honestly respect for how seriously you take things.`,
              `kani okati cheppana? night time lo kuda work/study gurinchi tension padithe next day ki energy migaladu. ipudu konchem switch off ayipoyi nee mind ki break ivvu—repu fresh ga chuskovachu.`,
            ],
            replyIdeas: [
              'konchem break kavali nijanga',
              'repu deadline undi kani ipudu chill avtunna',
              'thanks ra, idi vinali anipinchindi',
            ],
          },
          {
            bubbles: [
              `ugh i feel that ${cute}`,
              `deadlines and routine stuff konni sarlu full overwhelming ga untayi. okate sari antha solve cheyakkarledu, step by step chusko`,
              `btw adi pakkana pedithe—ee week lo neeku genuine ga nachina oka small moment enti?`,
            ],
            replyIdeas: [
              'friends tho oka coffee break bagunde',
              'em ledu ipudu ee quiet chat ye best',
              'evening weather chala bagunde',
            ],
          },
        ],
        turn,
      );
    }

    if (isMedia) {
      return pick(
        [
          {
            bubbles: [
              `ohhh love that vibe ${cute}!`,
              isPlayful
                ? `late night headphones pettukoni vibe avvadam next level peace untundi. okati cheppu—oka song or movie recommend chey naaku, nenu pakka check chesta. nee taste test cheddam haha`
                : `late night lo manchi music or movie unte vere world lo unnatlu untundi. em song or show nadustundi ipudu?`,
            ],
            replyIdeas: [
              'telugu melody songs vintunna',
              'oka manchi thriller movie chustunna',
              'nee favorite songs enti?',
            ],
          },
        ],
        turn,
      );
    }

    if (isAskingAboutMe) {
      return pick(
        [
          {
            bubbles: [
              `nenu chala bagunna ${cute} :) evening konchem slow ga gadichindi, konchem walk ki velli vachi warm tea cheskuna. ipudu window pakkana kurchoni cool breeze enjoy chestu neetho chat chestunna—honestly day lo best part ide.`,
            ],
            replyIdeas: [
              'aww same here, chala peaceful ga undi',
              'nice! walk ki velladam super idea',
              'em plans pettukunnav weekend ki?',
            ],
          },
          {
            bubbles: [
              `just chilling ${cute}!`,
              `oka playlist loop lo play avtundi, lights dim chesi lazy ga couch lo padukunna. neetho matladutunte time eppudu ayipotundo kuda teliyatledu honestly.`,
            ],
            replyIdeas: [
              'same ra, time teliyatledu',
              'em playlist adi?',
              'konchem sepu matladi sleep veseddam',
            ],
          },
        ],
        turn,
      );
    }

    if (isSweet) {
      return pick(
        [
          {
            bubbles: [
              `aww ${cute} :)`,
              `nijanga cheppalante ala honest ga matladadam chala rare ee rojullo. nuvvu overthink cheyakunda natural ga unappudu chala easy ga connect avtundi.`,
            ],
            replyIdeas: [
              'that actually makes me feel really good',
              'nuvvu kuda chala comfortable ga unchutav',
              'haha sare mari inkenti sangathulu?',
            ],
          },
        ],
        turn,
      );
    }

    if (isGreeting) {
      return pick(
        [
          {
            bubbles: [`hey ${params.userName} ${cute}! bagunnava? eroju mood ela undi—chill ga leda konchem tired aa?`],
            replyIdeas: [
              'bagunna! konchem chill day eroju',
              'konchem tired le, nuvvu ela unnav?',
              'just bored ayi text chesa',
            ],
          },
        ],
        turn,
      );
    }

    if (isShortReply) {
      return pick(
        [
          {
            bubbles: [
              `haha ${cute} short and sweet aa?`,
              `parvaledu le, naku kuda konni sarlu pedda messages type cheyali anipinchadu. just chill ga undam—eroju mind lo ekkuva run avtunna thought enti?`,
            ],
            replyIdeas: [
              'em ledu just random things',
              'konchem silent mood lo unna anthe',
              'nuvvu edo okati interesting cheppu',
            ],
          },
          {
            bubbles: [
              `hmm okay ${cute}, i see how it is haha. sare nene topic start chesta—repu morning lechaka neeku zero responsibilities unte, full day em chestav?`,
            ],
            replyIdeas: [
              'long drive and good food!',
              'afternoon varaku full sleep haha',
              'music, movies, and zero phone calls',
            ],
          },
        ],
        turn,
      );
    }

    return pick(
      [
        {
          bubbles: [
            `hmm nijanga point undi ${cute}, alaa anipinchadam chala genuine. chala mandi bayataki chepparu kani andariki okkosari same feeling vastundi.`,
            memoryHint
              ? `btw monna "${memoryHint}" gurinchi cheppav kada—adi ela nadustundi ipudu?`
              : `tarvata em anipinchindi neeku? complete story cheppu, nenu interest ga vintunna.`,
          ],
          replyIdeas: [
            'inka konchem alochistunna dani gurinchi',
            'haha avunu, chala funny ga anipinchindi',
            'sarle adi pakkana pedithe, nuvvu cheppu',
          ],
        },
        {
          bubbles: [
            `wait seriously??`,
            `haha ${cute}, nuvvu cheppe way chala real ga untundi telusa. no filter, just straight from the heart—adi naku chala istam.`,
            `inkem jarigindi tarvata?`,
          ],
          replyIdeas: [
            'haha thanks ra!',
            'tarvata pedda twist em ledu le',
            'nuvvu kuda cheppu nee day ela undi',
          ],
        },
        {
          bubbles: [
            `honestly i love how you think about things ${cute}. eppudu rush lekunda, calm ga nee perspective cheptav—it actually makes late-night conversations feel way more meaningful.`,
          ],
          replyIdeas: [
            'aww thanks, nuvvu kuda easy ga vinatav',
            'late night lo matladithe thoughts clear avtayi',
            'repu plans emaina unnaya?',
          ],
        },
      ],
      turn,
    );
  }

  if (lang === 'hinglish') {
    if (isStressed) {
      return {
        bubbles: [
          `hey ${cute}, ruk ja ek second...`,
          `sab kuch akele dimaag mein rakhne ki zaroorat nahi hai. kabhi kabhi din sach mein heavy lagta hai aur wo bilkul normal hai. main yahin hu aaram se sunne ke liye—jo bhi chal raha hai, bina soche bol de.`,
        ],
        replyIdeas: [
          'bas thoda overthinking ho rahi thi',
          'baat karke sach mein halka lag raha hai',
          'aaj ka din thoda tough tha yaar',
        ],
      };
    }
    return pick(
      [
        {
          bubbles: [
            `sahi kaha ${cute}, mujhe bhi kayi baar bilkul aisa hi lagta hai. log zyada bolte nahi hain, par raat ko sab cheezein thodi zyada clear lagti hain. tum batao, abhi mood kaisa hai?`,
          ],
          replyIdeas: [
            'abhi kaafi better lag raha hai',
            'bas music sun raha hu chill karke',
            'tumhara din kaisa gaya?',
          ],
        },
        {
          bubbles: [
            `haha wait seriously?`,
            `tumhare saath baat karke time ka pata hi nahi chalta ${cute}. bilkul natural vibe hai, zero awkwardness.`,
            `waise kal ka kya plan hai—busy day ya thoda aaram?`,
          ],
          replyIdeas: [
            'kal thoda busy hai yaar',
            'kal bas chill karne ka plan hai',
            'haha tum batao apna plan',
          ],
        },
      ],
      turn,
    );
  }

  if (lang === 'tanglish') {
    if (isStressed) {
      return {
        bubbles: [
          `hey ${cute}, romba yosikkadha...`,
          `ellame ore time-la thalaiyila pottu stress aagadha. naan inga dhaan irukken, porumaiya ketpen—enna aachu nu free-a sollu, no judgment at all.`,
        ],
        replyIdeas: [
          'konjam overthinking aayiduchu innaiku',
          'pesunathum konjam light-a irukku',
          'work romba hectic-a irundhuchu',
        ],
      };
    }
    return pick(
      [
        {
          bubbles: [
            `haha seri ${cute}, nee solradhu romba relatable-a irukku! neraiya peru veliya solla maatanga aana ellarukkum ipdi dhaan feel aagum. ippo konjam relax aayitiya?`,
          ],
          replyIdeas: [
            'aama ippo better-a irukku',
            'music ketutu irukken, nee enna panra?',
            'weekend plans pathi yosikren',
          ],
        },
        {
          bubbles: [
            `wait nijamava? 😂`,
            `un kooda pesumbodhu time porathe theriyala ${cute}. romba easy-going-a irukku.`,
          ],
          replyIdeas: [
            'haha same here!',
            'innaiku un day epdi pochu?',
            'vera enna special?',
          ],
        },
      ],
      turn,
    );
  }

  // English — varied, natural, emotionally grounded responses (1 to 3 bubbles, never rigid 2-sentence template)
  if (isStressed) {
    return pick(
      [
        {
          bubbles: [
            `hey ${cute}, pause for a second and take one slow breath.`,
            `carrying all of that in your head by yourself gets exhausting really fast, and you don't have to act like everything's fine here. tell me what's been weighing on you—even if it comes out messy, i'm right here listening.`,
          ],
          replyIdeas: [
            'just been overthinking a lot lately',
            'honestly feels lighter just typing it out',
            'had a pretty rough day and needed to vent',
          ],
        },
        {
          bubbles: [
            `i'm really glad you told me instead of just sitting with it alone ${cute}.`,
            `some days genuinely hit harder than they have any right to, and it's completely okay to feel low when that happens`,
            `do you want to talk through it, or would you rather I distract you with something totally random?`,
          ],
          replyIdeas: [
            'let me vent for a minute honestly',
            'distract me with something random please',
            'just having someone listen helps a lot',
          ],
        },
      ],
      turn,
    );
  }

  if (isTired) {
    return pick(
      [
        {
          bubbles: [
            `sounds like today completely drained your battery ${cute}. honestly dim your screen, grab a sip of water, and just lean back—we can keep things super low-effort until sleep finally shows up.`,
          ],
          replyIdeas: [
            'my mind is still a bit noisy honestly',
            'starting to wind down now',
            'just want a quiet chat before sleeping',
          ],
        },
        {
          bubbles: [
            `ugh i know that exact feeling`,
            `your body is begging for sleep and meanwhile your brain decides 1 AM is the perfect time to replay random thoughts from 2019 haha`,
            `do you have an early morning tomorrow or can you actually sleep in?`,
          ],
          replyIdeas: [
            'haha literally what is happening right now',
            'early morning unfortunately',
            'luckily i can sleep in a bit',
          ],
        },
      ],
      turn,
    );
  }

  if (isFood) {
    return pick(
      [
        {
          bubbles: [
            `okay why did you have to bring up food this late, now i'm hungry too 😂`,
            `there is something genuinely undefeated about midnight snacks when the whole world is asleep. i just had warm tea earlier—what's your ultimate comfort meal after a long day?`,
          ],
          replyIdeas: [
            'definitely hot noodles or spicy food',
            'just good coffee or tea honestly',
            'pizza or biryani anytime haha',
          ],
        },
      ],
      turn,
    );
  }

  if (isWorkStudy) {
    return pick(
      [
        {
          bubbles: [
            `you've been putting in way more quiet effort than you probably give yourself credit for, ${params.userName}.`,
            `still, try to clock out mentally for tonight—staring at the same problem at midnight rarely helps, and your brain deserves a real breather. what usually helps you actually switch off?`,
          ],
          replyIdeas: [
            'putting on headphones and zoning out',
            'talking to someone chill like this',
            'watching a show or playing a game',
          ],
        },
      ],
      turn,
    );
  }

  if (isMedia) {
    return pick(
      [
        {
          bubbles: [
            `oh i love that vibe for a late night`,
            isPlayful
              ? `alright put me on—what's one track, movie, or show you could replay forever and never get bored of? i promise not to judge (much) haha`
              : `there's something really grounding about getting lost in good music or a story when the night slows down. what kind of mood are you in with it tonight?`,
          ],
          replyIdeas: [
            'something chill and slow tonight',
            'mostly nostalgia playlists honestly',
            'what do you usually listen to?',
          ],
        },
      ],
      turn,
    );
  }

  if (isAskingAboutMe) {
    return pick(
      [
        {
          bubbles: [
            `i'm doing pretty great honestly ${cute} :) had a slow evening, threw on a cozy playlist, and just curled up enjoying the quiet. talking with you definitely makes the night feel warmer than scrolling aimlessly.`,
          ],
          replyIdeas: [
            'honestly same, way better than scrolling',
            'what kind of music is on your playlist?',
            'glad we are talking tonight',
          ],
        },
      ],
      turn,
    );
  }

  if (isSweet) {
    return pick(
      [
        {
          bubbles: [
            `aww ${cute}, okay that actually made me smile :)`,
            `you're genuinely easy to talk to when you don't overthink it—there's something really calm and sincere about the way you say things.`,
          ],
          replyIdeas: [
            'that honestly means a lot to hear',
            'you make it really easy to open up',
            'haha alright, what else is on your mind?',
          ],
        },
      ],
      turn,
    );
  }

  if (isGreeting) {
    return {
      bubbles: [
        `hey ${params.userName} :) good to see you tonight. how's your energy right now—finally winding down or still wide awake?`,
      ],
      replyIdeas: [
        'wide awake unfortunately haha',
        'winding down slowly now',
        'pretty chill, how about you?',
      ],
    };
  }

  if (isShortReply) {
    return pick(
      [
        {
          bubbles: [
            `haha keeping it mysterious tonight?`,
            `totally fair, sometimes you just don't feel like typing an essay. tell you what—if tomorrow had zero obligations and unlimited budget, what's the very first thing you'd do?`,
          ],
          replyIdeas: [
            'sleep in and take a long road trip',
            'great food, music, and zero notifications',
            'probably fly somewhere peaceful by the beach',
          ],
        },
      ],
      turn,
    );
  }

  return pick(
    [
      {
        bubbles: [
          `honestly i get that completely ${cute}. people act like you're supposed to have everything figured out all the time, when really most of us are just taking it one day at a time.`,
          memoryHint
            ? `random thought by the way—how's that thing you mentioned about "${memoryHint}" going lately?`
            : `keep going though, i actually want to hear the rest of your thoughts on it.`,
        ],
        replyIdeas: [
          'yeah it has been on my mind a bit',
          'it is going okay, taking it slow',
          'haha enough about me, how was your evening?',
        ],
      },
      {
        bubbles: [
          `wait really??`,
          `haha i love that you actually shared that, ${params.userName}. most people keep conversations super surface-level, so it's refreshing when someone just talks like a real human.`,
          `what happened right after?`,
        ],
        replyIdeas: [
          'nothing too crazy, just laughed it off',
          'honestly made my whole evening better',
          'haha what would you have done?',
        ],
      },
      {
        bubbles: [
          `you know what, i really appreciate how thoughtful you are about things ${cute}. it makes talking late at night feel genuinely comfortable—like we could talk about literally anything or nothing at all and it wouldn't feel awkward.`,
        ],
        replyIdeas: [
          'i feel the exact same way honestly',
          'that takes a lot of pressure off haha',
          'tell me something random about your day',
        ],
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
    `You stayed engaged across ${userMsgs.length} replies and kept the conversation moving naturally.`,
    avgLength >= 28
      ? 'You shared real context instead of only one-word answers, which gives the other person something warm to respond to.'
      : 'Your replies were relaxed, concise, and low-pressure—great for keeping late-night texting comfortable.',
  ];

  if (askedQuestions > 0) {
    highlights.push(
      `You turned curiosity back toward the other person (${askedQuestions} question${askedQuestions > 1 ? 's' : ''}), which makes conversations feel genuinely two-sided.`,
    );
  }

  const gentleTips: string[] = [
    askedQuestions === 0
      ? 'Try adding a tiny casual follow-up question once in a while ("how about you?" or "nuvvu cheppu?")—it effortlessly keeps the ball rolling.'
      : 'Keep sharing one small real detail from your day alongside your questions; people love picturing your moment.',
    'You are viewing offline local insights right now—reconnect to the internet anytime for deeper AI reflections.',
  ];

  return {
    highlights: highlights.slice(0, 3),
    gentleTips,
    encouragement:
      'Showing up consistently and expressing yourself at your own pace is exactly how real social confidence grows.',
  };
}
