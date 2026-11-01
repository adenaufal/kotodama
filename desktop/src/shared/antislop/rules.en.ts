// English rules, from the anti-slop-writing skill (v4.1, with gaps filled
// from v2.1's stricter lists). Calibrated for replies of one to three
// sentences: long-form rules (paragraph rhythm and the like) are left out.

import {
  AP,
  B,
  E,
  closingHits,
  openerHits,
  reHits,
  wordRules,
  type OpenerPattern,
  type ScanContext,
  type SlopRule,
  type WordRow,
} from './rule';
import { leadEnd } from './text';

const re = (source: string, flags = 'giu') => new RegExp(source, flags);
const anchored = (source: string) => new RegExp(`^(?:${source})`, 'iu');

// ---------------------------------------------------------------- openers

const INTERJ = '(?:(?:wow|oh|ah|man|omg|yes|yeah|yep|honestly|seriously|okay|ok)[\\s,!.]+)?';
const FILLER =
  '(?:[\\s,]+(?:here|there|honestly|really|truly|tbh|fr|imo|man|bro|friend|my\\s+friend|sir|indeed|for\\s+sure|too|again|as\\s+always|btw|so\\s+much|a\\s+lot|lol))*';
const BANG = '(?:\\s*!+)?';
const PRAISE_ADJ =
  'great|excellent|fantastic|amazing|brilliant|awesome|wonderful|insightful|fascinating|incredible|terrific|superb|outstanding|phenomenal|stellar|thoughtful|powerful';
const PRAISE_NOUN =
  'points?|questions?|takes?|threads?|posts?|insights?|observations?|perspectives?|breakdowns?|shares?|reads?|call-?outs?|analys[ie]s|reminders?|thoughts?|summar(?:y|ies)|write-?ups?|pieces?|articles?|advice|tips?|stuff|content|work|job|framing|explanations?';
const THIS_IS = `(?:this|that|it)(?:\\s+is|${AP}s)`;

const EN_OPENERS: OpenerPattern[] = [
  // "Great point!", "What an insightful thread", "This is such a great take". Not "A great question is ...".
  {
    re: anchored(
      `${INTERJ}(?:what\\s+an?\\s+|such\\s+an?\\s+|${THIS_IS}\\s+(?:such\\s+)?an?\\s+)?(?:(?:really|very|truly|so|super|absolutely)\\s+)?(?:${PRAISE_ADJ})\\s+(?:${PRAISE_NOUN})${E}${FILLER}${BANG}`,
    ),
  },
  { re: anchored(`${INTERJ}what\\s+an?\\s+(?:thread|take|post|read|breakdown|question|point)${E}${FILLER}${BANG}`) },
  // "Absolutely!", "Certainly." (but not "Absolutely not.")
  {
    re: anchored(
      `${INTERJ}(?:absolutely|certainly)${E}(?![\\s,]+(?:not|no)${E})(?:\\s+(?:right|true|agreed?|correct))?${FILLER}${BANG}`,
    ),
  },
  { re: anchored(`${INTERJ}of\\s+course\\s*!+`) },
  // "Love this!", "I love how you put this", "Loved this thread"
  {
    re: anchored(
      `${INTERJ}(?:i\\s+)?(?:(?:absolutely|really|just|totally|truly)\\s+)?lov(?:e|ed|ing)\\s+(?:this|that|it(?!\\s+when${E})|how\\s+you|the\\s+way\\s+you|your\\s+(?:take|thread|post|point|framing|perspective|breakdown|work))${E}(?:\\s+(?:so\\s+much|a\\s+lot|take|thread|post|one|framing|breakdown|perspective))?${FILLER}${BANG}`,
    ),
  },
  { re: anchored(`${INTERJ}(?:${THIS_IS}\\s+)?(?:so|so\\s+so|sooo+)\\s+true${E}${FILLER}${BANG}`) },
  // "This is so insightful", "So helpful!", "Well said.", "Spot on!"
  {
    re: anchored(
      `${INTERJ}(?:${THIS_IS}\\s+)?(?:so|super|really|very|incredibly|truly)\\s+(?:insightful|helpful|valuable|useful|inspiring|eye-opening)${E}${FILLER}${BANG}`,
    ),
  },
  { re: anchored(`${INTERJ}(?:well[\\s-](?:said|put)|spot[\\s-]on)${E}${FILLER}${BANG}`) },
  { re: anchored(`${INTERJ}(?:i\\s+)?could(?:n${AP}?t|\\s+not)\\s+agree\\s+more${E}${FILLER}${BANG}`) },
  { re: anchored(`${INTERJ}(?:thank\\s+you|thanks)(?:\\s+so\\s+much)?\\s+for\\s+sharing(?:\\s+(?:this|that|it))?${E}${FILLER}${BANG}`) },
  { re: anchored(`${INTERJ}you(?:${AP}re|\\s+are)\\s+(?:absolutely|so|totally|completely|100%)\\s+right${E}${FILLER}${BANG}`) },
  // Agreement itself is fine; the exclamation version reads as filler: "Totally agree!"
  {
    re: anchored(
      `${INTERJ}(?:totally|completely|fully|100%|wholeheartedly)\\s+agreed?(?:\\s+with\\s+(?:this|that|you|everything))?${FILLER}\\s*!+`,
    ),
  },
];

// ---------------------------------------------------------------- chat artifacts and bait

const EN_CLOSER = re(
  [
    `(?:i\\s+)?hope\\s+(?:this|that|it)\\s+helps(?:\\s+(?:a\\s+bit|a\\s+little|some|somewhat|you|someone|anyone|others))?(?=\\s*(?:[!.:)]|$)|\\s*\\p{Extended_Pictographic})`,
    `let\\s+me\\s+know\\s+if\\s+(?:you\\s+have\\s+any\\s+(?:other\\s+|more\\s+|further\\s+)?questions|(?:you\\s+need|there${AP}s|there\\s+is)\\s+anything\\s+else|(?:this|that)\\s+helps)`,
    `feel\\s+free\\s+to\\s+(?:reach\\s+out|ask(?:\\s+(?:me\\s+)?(?:any\\s+)?questions)?)`,
    `(?:don${AP}t|do\\s+not)\\s+hesitate\\s+to\\s+(?:reach\\s+out|ask)`,
    `is\\s+there\\s+anything\\s+else\\s+(?:i\\s+can|you(?:${AP}d|\\s+would))`,
    `would\\s+you\\s+like\\s+me\\s+to`,
    `i(?:${AP}d|\\s+would)\\s+be\\s+(?:happy|glad)\\s+to\\s+(?:help|explain|elaborate|clarify)`,
  ]
    .map((s) => `${B}${s}`)
    .join('|'),
);

const EN_AI = re(
  [
    `as\\s+an?\\s+(?:ai|artificial\\s+intelligence)(?:\\s+(?:language\\s+model|assistant|model|chatbot))?(?=\\s*,)`,
    `as\\s+an?\\s+(?:large\\s+)?language\\s+model`,
    `i(?:${AP}m|\\s+am)\\s+(?:just\\s+)?an?\\s+(?:ai|artificial\\s+intelligence)(?:\\s+(?:language\\s+model|assistant|model|chatbot))?(?=\\s*[,.;!]|\\s+(?:and|so|but|without|with\\s+no)${E})`,
    `i\\s+don${AP}t\\s+have\\s+personal\\s+(?:opinions|experiences?|feelings|views)`,
  ]
    .map((s) => `${B}${s}`)
    .join('|'),
);

const SCAFFOLD_START = anchored(
  `(?:(?:sure|okay|ok|absolutely|certainly|of\\s+course)[!,.]?\\s+here(?:${AP}s|\\s+is|\\s+are)${E}|(?:reply|response|draft|tweet)(?:\\s*\\d+)?\\s*:)`,
);
const SCAFFOLD_ANY = re(
  `${B}here(?:${AP}s|\\s+is|\\s+are)\\s+(?:a|an|the|my|your|some|one|two|three)\\s+(?:(?:possible|potential|suggested|short|shorter|quick|draft|revised|casual|witty|thoughtful|concise|friendly|punchy|reply)\\s+)*(?:reply|replies|response|responses|draft|drafts|version|versions|option|options|tweet|tweets)${E}`,
);

function scaffoldHits(ctx: ScanContext) {
  const at = leadEnd(ctx.prose);
  const m = SCAFFOLD_START.exec(ctx.prose.slice(at));
  const hits = m ? [{ start: at, end: at + m[0].length }] : [];
  return [...hits, ...reHits(SCAFFOLD_ANY, ctx.prose, (s) => !hits.some((h) => s < h.end))];
}

const EN_BAIT_CLOSER = anchored(
  `(?:(?:so|anyway|curious|honest\\s+question|genuine\\s+question)[,:]?\\s+)?(?:what\\s+do\\s+you\\s+(?:all\\s+|guys\\s+|folks\\s+|y${AP}all\\s+)?think|what\\s+are\\s+your\\s+thoughts|what${AP}s\\s+your\\s+take|(?:any|your)\\s+thoughts|thoughts(?:\\s+on\\s+this)?|agree(?:\\s+or\\s+disagree)?|(?:do|would)\\s+you\\s+agree|who\\s+else(?:\\s+(?:agrees|relates|feels\\s+(?:this|the\\s+same)|has\\s+(?:seen|noticed)\\s+this))?|am\\s+i\\s+(?:wrong|the\\s+only\\s+one))(?:\\s+(?:guys|all|folks|everyone|y${AP}all))?\\s*\\?+[\\s!?.]*$`,
);
const EN_BAIT_ANY = re(
  [
    `let\\s+me\\s+know\\s+(?:what\\s+you\\s+think\\s+)?(?:in|down\\s+in)\\s+the\\s+comments`,
    `drop\\s+(?:your|a|some)\\s+(?:thoughts|comments?|takes?|opinions?)(?:\\s+(?:below|in\\s+the\\s+comments|down\\s+below))?`,
    `share\\s+your\\s+(?:thoughts|experiences?|opinions?|takes?)\\s+(?:below|in\\s+the\\s+comments)`,
    `comment\\s+below`,
    `sound\\s+off\\s+(?:below|in\\s+the\\s+comments)`,
    `tell\\s+me\\s+in\\s+the\\s+comments`,
    `tag\\s+(?:someone|a\\s+friend|a\\s+founder)\\s+who`,
    `(?:like|rt|retweet|repost)\\s+if\\s+you\\s+agree`,
    `follow\\s+(?:me\\s+)?for\\s+more`,
    `let${AP}s\\s+discuss`,
    `(?:i${AP}d|i\\s+would|would)\\s+love\\s+to\\s+hear\\s+(?:your\\s+thoughts|your\\s+takes?|what\\s+you\\s+(?:all\\s+)?think|everyone${AP}s\\s+thoughts)`,
    `curious\\s+(?:to\\s+hear\\s+)?what\\s+(?:you\\s+all|y${AP}all|everyone|others|people|folks)\\s+think`,
  ]
    .map((s) => `${B}${s}${E}`)
    .join('|'),
);

// Vague attribution: only where the phrase starts a sentence or clause, so
// "our research shows" and "MIT research shows" pass.
const CLAUSE_LEAD =
  '(?<=^|[\\n.!?;:,(\\u{201C}"]\\s*|\\b(?:and|but|so|because|since|plus|also|yet|though|although|while|that|as|cause|cuz|coz|if|when|now|still|even)\\s+)';
const EN_VAGUE = re(
  [
    `${CLAUSE_LEAD}(?:(?:many|several|multiple|numerous|countless|recent|some|most|new|other|various|plenty\\s+of)\\s+)?(?:studies|research|scientists|experts|researchers|economists|analysts|psychologists|doctors|scholars|surveys)\\s+(?:(?:have|has)\\s+)?(?:(?:consistently|repeatedly|now|all|long)\\s+)?(?:show|shows|shown|showed|suggest|suggests|suggested|prove|proves|proven|proved|confirm|confirms|confirmed|say|says|said|agree|agrees|agreed|argue|argues|argued|warn|warns|warned|believe|believes|note|notes|noted|claim|claims|claimed|found|find|finds|indicate|indicates|recommend|recommends|tell\\s+us)${E}`,
    `${B}according\\s+to\\s+(?:(?:many|some|most|several|leading|top)\\s+)?(?:experts|studies|research|scientists|researchers|sources|analysts|reports|science)${E}(?!\\s+(?:at|from|by|in|of|on)${E})`,
    `${B}it(?:${AP}s|\\s+is)\\s+(?:widely|generally|commonly)\\s+(?:believed|regarded|accepted|known|recognized|recognised|agreed|considered)${E}`,
    `${B}many\\s+(?:experts\\s+)?believe${E}`,
    `${B}science\\s+says${E}`,
    `${B}industry\\s+reports\\s+(?:suggest|show)${E}`,
    `${B}observers\\s+(?:note|say)${E}`,
  ].join('|'),
);

const STOCK: [key: string, source: string, label: string, hint: string][] = [
  ['sink-in', `${B}let\\s+that\\s+sink\\s+in${E}`, '"let that sink in"', 'Cut it and let the fact stand on its own.'],
  [
    'read-again',
    `(?<=^|[.!?\\n]\\s*)read\\s+that\\s+(?:again|twice)[.!]*(?=\\s|$)`,
    '"read that again"',
    'Cut it and let the fact stand on its own.',
  ],
  ['heres-the-thing', `${B}here(?:${AP}s|\\s+is)\\s+the\\s+(?:thing|truth)${E}`, '"here\'s the thing"', 'Cut the setup line and state the point.'],
  ['be-clear', `${B}let\\s+me\\s+be\\s+(?:clear|honest)${E}`, '"let me be clear"', 'Cut the setup line and state the point.'],
  [
    'gets-interesting',
    `${B}here(?:${AP}s|\\s+is)\\s+where\\s+it\\s+gets\\s+(?:interesting|good|wild)${E}`,
    '"here\'s where it gets interesting"',
    'Cut the setup line and state the point.',
  ],
  [
    'break-down',
    `${B}let(?:\\s+me|${AP}s)\\s+break\\s+(?:this|it|that)\\s+down${E}`,
    '"let me break this down"',
    'Cut the scaffolding and give the point.',
  ],
  ['honestly', `(?<=^|[.!?\\n]\\s*)(?:but\\s+)?honestly\\?`, '"But honestly?"', 'Cut the fake-candid setup and state the point.'],
];

// ---------------------------------------------------------------- vocabulary

const PUFFERY: WordRow[] = [
  ['pivotal', 'pivotal'],
  ['crucial', 'crucial(?:ly)?'],
  ['paramount', 'paramount'],
  ['indispensable', 'indispensable'],
  ['invaluable', 'invaluable'],
  ['quintessential', 'quintessential'],
  ['groundbreaking', 'ground-?breaking'],
  ['transformative', 'transformative'],
  ['game-changer', 'game[\\s-]?chang(?:er|ers|ing)'],
  ['revolutionize', 'revolutioni[sz](?:e|es|ed|ing)|revolutionary'],
  ['profound', 'profound(?:ly)?'],
  ['testament', 'testament\\s+to', '"a testament to"'],
  ['unparalleled', 'unparall?eled'],
  ['unwavering', 'unwavering'],
  ['vibrant', 'vibrant'],
  ['bustling', 'bustling'],
  ['nestled', 'nestled'],
  ['breathtaking', 'breathtaking'],
  ['seamless', 'seamless(?:ly)?'],
  ['cutting-edge', 'cutting[\\s-]edge'],
  ['state-of-the-art', 'state[\\s-]of[\\s-]the[\\s-]art'],
  ['robust', 'robust'],
  ['multifaceted', 'multi-?faceted'],
  ['holistic', 'holistic(?:ally)?'],
  ['meticulous', 'meticulous(?:ly)?'],
  ['intricate', 'intricate|intricacies'],
  ['nuanced', 'nuanced'],
  ['comprehensive', 'comprehensive'],
  ['innovative', 'innovative'],
  ['compelling', 'compelling'],
  ['remarkable', 'remarkabl[ey]'],
  ['notably', 'notably'],
  ['undeniably', 'undeniabl[ey]'],
  ['tirelessly', 'tireless(?:ly)?'],
  ['poignant', 'poignant(?:ly)?'],
  ['commendable', 'commendable'],
];

const AI_VERBS: WordRow[] = [
  ['delve', 'delv(?:e|es|ed|ing)'],
  ['underscore', 'underscor(?:e|es|ed|ing)'],
  ['showcase', 'showcas(?:e|es|ed|ing)'],
  ['foster', 'foster(?:s|ed|ing)?'],
  ['garner', 'garner(?:s|ed|ing)?'],
  ['bolster', 'bolster(?:s|ed|ing)?'],
  ['embark', 'embark(?:s|ed|ing)?'],
  ['leverage', 'leverag(?:e|es|ed|ing)'],
  ['utilize', 'utili[sz](?:e|es|ed|ing|ation)'],
  ['facilitate', 'facilitat(?:e|es|ed|ing)'],
  ['elucidate', 'elucidat(?:e|es|ed|ing)'],
  ['illuminate', 'illuminat(?:e|es|ed|ing)'],
  ['encompass', 'encompass(?:es|ed|ing)?'],
  ['cultivate', 'cultivat(?:e|es|ed|ing)'],
  ['exemplify', 'exemplif(?:y|ies|ied|ying)'],
  ['embody', 'embod(?:y|ies|ied|ying)'],
  ['transcend', 'transcend(?:s|ed|ing)?'],
  ['harness', 'harness(?:es|ed|ing)?\\s+(?:the|its|their|your|our|this|that|these)', '"harness"'],
  ['spearhead', 'spearhead(?:s|ed|ing)?'],
  ['streamline', 'streamlin(?:e|es|ed|ing)'],
  ['galvanize', 'galvani[sz](?:e|es|ed|ing)'],
  ['resonate', 'resonat(?:e|es|ed|ing)'],
  ['elevate', 'elevat(?:e|es|ing)'],
  ['empower', 'empower(?:s|ed|ing|ment)?'],
];

const POETIC: WordRow[] = [
  ['tapestry', 'tapestr(?:y|ies)'],
  ['landscape', 'landscapes?(?!\\s+(?:mode|orientation|photos?|photography|view)\\b)'],
  ['realm', 'realms?'],
  ['paradigm', 'paradigms?'],
  ['journey', `(?<!(?:user|customer|buyer|patient|hero${AP}s)\\s)journeys?`],
  ['nexus', 'nexus'],
  ['interplay', 'interplay'],
  ['mosaic', 'mosaic'],
  ['beacon', 'beacons?'],
  ['cornerstone', 'cornerstones?'],
  ['linchpin', 'linchpins?'],
  ['bedrock', 'bedrock'],
  ['crucible', 'crucible'],
  ['odyssey', 'odyssey'],
  ['confluence', 'confluence'],
  ['hallmark', 'hallmarks?'],
  ['catalyst', 'catalysts?'],
  ['symphony', 'symphony'],
  ['fabric', 'fabric\\s+of\\s+(?:society|our|the|modern|everyday)', '"the fabric of"'],
];

const CONNECTIVES: WordRow[] = [
  ['furthermore', 'furthermore'],
  ['moreover', 'moreover'],
  ['additionally', 'additionally'],
  ['consequently', 'consequently'],
  ['thus', 'thus'],
  ['hence', 'hence'],
  ['nonetheless', 'nonetheless'],
  ['nevertheless', 'nevertheless'],
  ['accordingly', 'accordingly'],
  ['thereby', 'thereby'],
  ['henceforth', 'henceforth'],
];

const PHRASES: WordRow[] = [
  [
    'today',
    `in\\s+today${AP}s\\s+(?:(?:fast-paced|ever-changing|ever-evolving|digital|modern|hyper-connected)\\s+)?(?:world|age|era|landscape|climate|market|economy)|in\\s+an\\s+era\\s+(?:of|where)|ever-evolving|fast-paced\\s+world|in\\s+the\\s+digital\\s+age`,
    '"in today\'s world"',
  ],
  [
    'worth-noting',
    `it${AP}s\\s+worth\\s+noting|it\\s+is\\s+worth\\s+noting|worth\\s+noting\\s+that|it(?:${AP}s|\\s+is)\\s+important\\s+to\\s+(?:note|remember|understand|recognize)|it\\s+should\\s+be\\s+noted|needless\\s+to\\s+say|it\\s+goes\\s+without\\s+saying`,
    '"it\'s worth noting"',
  ],
  ['end-of-day', 'at\\s+the\\s+end\\s+of\\s+the\\s+day|when\\s+all\\s+is\\s+said\\s+and\\s+done', '"at the end of the day"'],
  [
    'summary',
    'in\\s+conclusion|in\\s+summary|to\\s+sum\\s+(?:it\\s+)?up|the\\s+bottom\\s+line\\s+is|the\\s+key\\s+takeaway|one\\s+thing\\s+is\\s+(?:clear|certain)',
    '"in conclusion"',
  ],
  [
    'role',
    'play(?:s|ed|ing)?\\s+an?\\s+(?:crucial|key|vital|pivotal|important|significant|major|central|critical|huge)\\s+role',
    '"plays a crucial role"',
  ],
  ['serves-as', '(?:serves|served|serving|stands|stood|standing)\\s+as\\s+(?:a|an|the)', '"serves as"'],
  ['paving', 'pav(?:e|es|ed|ing)\\s+the\\s+way', '"paving the way"'],
  ['forefront', 'at\\s+the\\s+forefront\\s+of', '"at the forefront"'],
  ['boundaries', 'push(?:es|ed|ing)?\\s+the\\s+boundaries', '"pushing the boundaries"'],
  ['shed-light', 'shed(?:s|ding)?\\s+(?:some\\s+|new\\s+)?light\\s+on', '"shed light on"'],
  ['deep-dive', `deep[\\s-]dive|div(?:e|es|ing)\\s+deep|let${AP}s\\s+dive\\s+in(?:to)?`, '"deep dive"'],
  [
    'navigate',
    'navigat(?:e|es|ed|ing)\\s+(?:the\\s+|these\\s+|this\\s+)?(?:complexit(?:y|ies)|challenges|landscape|nuances|intricacies|waters|uncertainty)',
    '"navigate the complexities"',
  ],
  [
    'unlock',
    'unlock(?:s|ed|ing)?\\s+(?:the|your|its|their|our|new|true|full)\\s+(?:full\\s+|true\\s+)?(?:potential|power|value|possibilities)',
    '"unlock the potential"',
  ],
  ['next-level', '(?:take|takes|took|taking)\\s+(?:it|this|things)\\s+to\\s+the\\s+next\\s+level|next-level', '"next level"'],
  ['myriad', '(?:a\\s+)?(?:myriad|plethora)(?:\\s+of)?', '"a myriad of"'],
  ['whether', `whether\\s+you${AP}re\\s+an?\\s+\\p{L}+(?:\\s+\\p{L}+)?\\s+or\\s+an?\\s+\\p{L}+`, '"whether you\'re a X or a Y"'],
];

// ---------------------------------------------------------------- structure

const NOT_JUST = re(
  [
    `(?:${B}not|n${AP}t)\\s+(?:just|merely|simply)\\s+(?:about\\s+)?[^.!?\\n]{1,60}?(?:[,;:\\u{2014}\\u{2013}]|\\.|\\s-)\\s*(?:it${AP}s|it\\s+is|this\\s+is|that${AP}s|that\\s+is|they${AP}re|they\\s+are|but|rather)${E}`,
    `(?:${B}not|n${AP}t)\\s+about\\s+[^.!?\\n]{1,60}?(?:[,;:\\u{2014}\\u{2013}]|\\.)\\s*(?:it${AP}s|it\\s+is|but)\\s+(?:all\\s+)?about${E}`,
    `${B}less\\s+about\\s+[^.!?\\n]{1,60}?\\s+(?:and\\s+)?more\\s+about${E}`,
  ].join('|'),
);
const NOT_ONLY = re(`${B}not\\s+only\\s+[^.!?\\n]{1,80}?${B}but(?:\\s+also)?${E}`);
const TACK_ON = re(
  `,\\s+(?:(?:thereby|ultimately|further|effectively|thus)\\s+)?(?:highlighting|underscoring|showcasing|emphasi[sz]ing|reflecting|symboli[sz]ing|demonstrating|illustrating|signall?ing|cementing|solidifying|reinforcing|ensuring|fostering|paving\\s+the\\s+way|contributing\\s+to|revolutioni[sz]ing|underlining|marking\\s+(?:a|an|the)|making\\s+it\\s+(?:a|an|the|clear|easier|harder|possible|essential|crucial)|creating\\s+(?:a|an)|setting\\s+the\\s+stage|leaving\\s+(?:a|an)\\s+(?:lasting|indelible))${E}`,
);
const RHETORICAL_QA = re(
  `(?<=^|[.!?\\n]\\s*)(?:(?:and|but|so)\\s+)?(?:the|my|our|your|their|his|her|its)\\s+(?:\\p{L}+\\s+){0,2}\\p{L}+\\?(?=\\s+\\S)|${B}why\\?\\s+because${E}`,
);

const VOCAB_HINT = 'Swap the hype word for the concrete fact, or a plain word.';
const VERB_HINT = 'Use a plain verb (use, show, help, build, look at) or cut it.';
const POETIC_HINT = 'Drop the metaphor and name the actual thing.';
const CONNECTIVE_HINT = 'Use a plain connector (also, so, but, still) or none.';
const PHRASE_HINT = 'Cut the stock phrase and say the specific thing.';

export const EN_RULES: SlopRule[] = [
  {
    id: 'en.chat.opener',
    lang: 'en',
    kind: 'phrase',
    severity: 'hard',
    label: 'chat opener',
    hint: 'Cut the praise or agreement opener and start with the actual point.',
    match: (ctx) => openerHits(ctx, EN_OPENERS),
  },
  {
    id: 'en.chat.closer',
    lang: 'en',
    kind: 'phrase',
    severity: 'hard',
    label: 'chat closer',
    hint: 'Cut the assistant sign-off and end on the last real sentence.',
    match: EN_CLOSER,
  },
  {
    id: 'en.chat.ai',
    lang: 'en',
    kind: 'phrase',
    severity: 'hard',
    label: 'chat artifact',
    hint: 'Remove the AI self-reference; write as the user.',
    match: EN_AI,
  },
  {
    id: 'en.chat.scaffold',
    lang: 'en',
    kind: 'phrase',
    severity: 'hard',
    label: 'chat artifact',
    hint: 'Remove the preamble or label; output only the reply itself.',
    match: scaffoldHits,
  },
  {
    id: 'en.bait.closer',
    lang: 'en',
    kind: 'pattern',
    severity: 'hard',
    label: 'engagement bait',
    hint: 'Cut the tacked-on "Thoughts?"; end on the point, or ask one specific question.',
    match: (ctx) => closingHits(ctx, EN_BAIT_CLOSER),
  },
  {
    id: 'en.bait.comments',
    lang: 'en',
    kind: 'phrase',
    severity: 'hard',
    label: 'engagement bait',
    hint: 'Cut the call for comments, likes or follows.',
    match: EN_BAIT_ANY,
  },
  {
    id: 'en.attribution.vague',
    lang: 'en',
    kind: 'phrase',
    severity: 'hard',
    label: 'vague attribution',
    hint: 'Name the source if the user gave one; otherwise say it as their own view. Never invent a citation.',
    match: EN_VAGUE,
  },
  ...STOCK.map(
    ([key, source, label, hint]): SlopRule => ({
      id: `en.stock.${key}`,
      lang: 'en',
      kind: 'phrase',
      severity: 'hard',
      label,
      hint,
      match: re(source),
    }),
  ),
  ...wordRules('en', 'vocab', PUFFERY, VOCAB_HINT),
  ...wordRules('en', 'verb', AI_VERBS, VERB_HINT),
  ...wordRules('en', 'noun', POETIC, POETIC_HINT),
  ...wordRules('en', 'connective', CONNECTIVES, CONNECTIVE_HINT),
  ...wordRules('en', 'phrase', PHRASES, PHRASE_HINT, { kind: 'phrase' }),
  {
    id: 'en.contrast.not-just',
    lang: 'en',
    kind: 'structure',
    severity: 'soft',
    label: '"not just X, it\'s Y"',
    hint: 'Say what it is directly instead of correcting a claim nobody made.',
    match: NOT_JUST,
  },
  {
    id: 'en.contrast.not-only',
    lang: 'en',
    kind: 'structure',
    severity: 'soft',
    label: '"not only \u{2026} but also"',
    hint: 'Make both points plainly, joined with "and".',
    match: NOT_ONLY,
  },
  {
    id: 'en.structure.tack-on',
    lang: 'en',
    kind: 'structure',
    severity: 'soft',
    label: 'participial tack-on',
    hint: 'End the sentence before the ", -ing" clause, or give that claim its own concrete sentence.',
    match: TACK_ON,
  },
  {
    id: 'en.structure.qa',
    lang: 'en',
    kind: 'structure',
    severity: 'soft',
    label: '"The result? \u{2026}"',
    hint: 'State the point directly instead of asking and answering your own question.',
    match: RHETORICAL_QA,
    strictOnly: true,
  },
];
