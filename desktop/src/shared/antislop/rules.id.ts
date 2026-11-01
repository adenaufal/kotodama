// Indonesian rules, from the anti-slop-writing-id skill (v4.1). Calibrated
// for X replies: informal Indonesian (gue/lo/aku/kamu, nggak, sih/kok/deh/dong,
// udah, aja, banget) and code-switching with English are natural there and are
// never flagged. Register-sensitive rules only fire outside a formal reply.

import {
  B,
  E,
  closingHits,
  openerHits,
  reHits,
  unlessFormal,
  wordRules,
  type Hit,
  type OpenerPattern,
  type ScanContext,
  type SlopRule,
  type WordRow,
} from './rule';
import { isUpper, leadEnd, sentenceSpans, words } from './text';

const re = (source: string, flags = 'giu') => new RegExp(source, flags);
const anchored = (source: string) => new RegExp(`^(?:${source})`, 'iu');

// ---------------------------------------------------------------- openers

const INTERJ =
  '(?:(?:wah+|wih+|wow+|waw+|wuih+|woah|whoa|ya\\s+ampun|masya\\s*allah|mashaallah|mashallah|asli|sumpah)[\\s,!.]+)?';
const PRAISE =
  'keren|mantap|mantab|mantul|kece|hebat|luar\\s+biasa|juara|bagus|menarik|inspiratif|insightful|bermanfaat|informatif|berguna|brilian|cakep|apik';
const FILL =
  '(?:\\s+(?:banget|bgt|bngt|sekali|parah|abis|pol|bener|beneran|asli|sih|nih|deh|dong|ya|yah|kak|kakak|bang|min|mas|mbak|gan|bro|sis|guys|gaes|bun|pak|bu|om|thread(?:-?nya)?|utas(?:-?nya)?|tulisan(?:-?nya)?|postingan(?:-?nya)?|penjelasan(?:-?nya)?|insight(?:-?nya)?|ini|itu|semua))*';
const BANG = '(?:\\s*!+)?';
const INTENS = '(?:sangat|super|benar-benar|bener-bener|luar\\s+biasa)';
const NOUN = '(?:pertanyaan|poin|point|thread|utas|tulisan|postingan|insight|penjelasan|pandangan|perspektif|analisis|ulasan|sudut\\s+pandang)';
const NOUN_ADJ =
  '(?:bagus|menarik|keren|bermanfaat|insightful|inspiratif|luar\\s+biasa|mantap|tepat|berharga|cerdas|brilian|hebat|informatif)';

const ID_OPENERS: OpenerPattern[] = [
  // Empty praise that is the whole sentence: "Wah keren banget!", "Mantap sekali!", "Menarik."
  {
    re: anchored(
      `${INTERJ}(?:(?:sangat|sungguh|benar-benar|bener-bener|super)\\s+)?(?:${PRAISE})(?:[\\s,]+(?:${PRAISE}))*${E}${FILL}${BANG}`,
    ),
    whole: true,
  },
  // "Great question" in Indonesian: "Pertanyaan bagus!", "Poin yang menarik", "Thread yang sangat bermanfaat!"
  { re: anchored(`${INTERJ}${NOUN}(?:-?nya)?\\s+yang\\s+(?:${INTENS}\\s+)?${NOUN_ADJ}${E}${FILL}${BANG}`) },
  { re: anchored(`${INTERJ}${NOUN}(?:-?nya)?\\s+(?:${INTENS}\\s+)?${NOUN_ADJ}${E}${FILL}\\s*!+`) },
  { re: anchored(`${INTERJ}(?:pertanyaan|poin|point)\\s+(?:${INTENS}\\s+)?${NOUN_ADJ}${E}${FILL}${BANG}`) },
  // Agreement is fine ("Setuju.", "Setuju, tapi ..."); the intensified exclamation is filler: "Setuju sekali!"
  {
    re: anchored(
      `${INTERJ}(?:(?:sangat|sungguh|bener-bener|benar-benar|super)\\s+(?:setuju|sepakat)|(?:setuju|sepakat|betul|benar|bener|tepat)\\s+(?:sekali|banget|bgt|parah|100%|seratus\\s+persen|pol))(?![\\p{L}\\p{N}])${FILL}\\s*!+`,
    ),
  },
  { re: anchored(`${INTERJ}tentu(?:\\s+saja)?\\s*!+|tentu\\s+saja\\s*,`) },
  { re: anchored(`(?:terima\\s+kasih|makasih)(?:\\s+banyak)?\\s+(?:sudah|telah|atas|untuk)\\s+(?:berbagi|membagikan)${E}${FILL}${BANG}`) },
  { re: anchored(`(?:anda|kamu)\\s+(?:benar|betul)\\s+sekali${E}${FILL}${BANG}`) },
];

// ---------------------------------------------------------------- chat artifacts and bait

const ID_CLOSER = re(
  [
    `semoga\\s+(?:(?:informasi|info|jawaban|penjelasan|tulisan|tips|thread|utas|ulasan)(?:-?nya|\\s+ini)?\\s+|ini\\s+)?(?:bermanfaat|membantu|berguna|menginspirasi)(?:\\s+(?:ya|yah|kak|semua|buat\\s+(?:kamu|kalian|semua|kita\\s+semua)|untuk\\s+(?:kamu|kalian|anda|semua|kita\\s+semua)|teman-teman|temen-temen|guys|gaes))*(?=\\s*(?:[!.:)]|$)|\\s*\\p{Extended_Pictographic})`,
    `(?:jika|kalau|kalo|bila|apabila)\\s+(?:ada|masih\\s+ada)\\s+(?:pertanyaan|yang\\s+ingin\\s+ditanyakan)[^.!?\\n]{0,40}?jangan\\s+ragu(?:\\s+untuk\\s+(?:bertanya|menghubungi(?:\\s+(?:saya|kami|aku))?))?`,
    `jangan\\s+ragu\\s+untuk\\s+(?:bertanya|menghubungi)`,
    `apakah\\s+ada\\s+(?:yang\\s+ingin|lagi\\s+yang)\\s+(?:anda|kamu)\\s+tanyakan`,
    `ada\\s+lagi\\s+yang\\s+bisa\\s+(?:saya|aku|kami)\\s+bantu`,
  ]
    .map((s) => `${B}${s}`)
    .join('|'),
);

const ID_AI = re(
  [
    `sebagai\\s+(?:sebuah\\s+)?(?:ai|kecerdasan\\s+buatan|model\\s+bahasa(?:\\s+ai)?|asisten\\s+(?:ai|virtual))(?=\\s*,)`,
    `saya\\s+(?:hanyalah\\s+|adalah\\s+)?(?:sebuah\\s+)?(?:model\\s+bahasa|asisten\\s+ai|kecerdasan\\s+buatan)`,
    `saya\\s+tidak\\s+memiliki\\s+(?:pendapat|pengalaman|perasaan)\\s+pribadi`,
  ]
    .map((s) => `${B}${s}${E}`)
    .join('|'),
);

const SCAFFOLD_START = anchored(
  `(?:(?:baik|oke|ok|okay|tentu|siap|tentu\\s+saja)[!,.]?\\s+(?:berikut|ini\\s+dia)${E}|(?:balasan|jawaban|draf|draft)(?:\\s*\\d+)?\\s*:)`,
);
const SCAFFOLD_ANY = re(
  `${B}berikut\\s+(?:adalah\\s+|ini\\s+)?(?:balasan|draf|draft|jawaban|respons|beberapa\\s+(?:opsi|pilihan|balasan|draf)|opsi|versi)${E}`,
);

function scaffoldHits(ctx: ScanContext): Hit[] {
  const at = leadEnd(ctx.prose);
  const m = SCAFFOLD_START.exec(ctx.prose.slice(at));
  const hits: Hit[] = m ? [{ start: at, end: at + m[0].length }] : [];
  return [...hits, ...reHits(SCAFFOLD_ANY, ctx.prose, (s) => !hits.some((h) => s < h.end))];
}

const YOU = '(?:kalian|kamu|lo|lu|elo|anda|teman-teman|temen-temen|kalian\\s+semua)';
const ID_BAIT_CLOSER = anchored(
  `(?:(?:jadi|nah|terus|trus|btw)[,]?\\s+)?(?:(?:gimana|bagaimana)\\s+(?:menurut|pendapat|dengan)\\s+${YOU}|(?:kalau|kalo|klo)\\s+(?:menurut\\s+)?${YOU}\\s+(?:gimana|bagaimana)|(?:menurut|pendapat)\\s+${YOU}\\s+(?:gimana|bagaimana)|setuju\\s+(?:nggak|ngga|gak|ga|enggak|engga|tidak|gk)|ada\\s+yang\\s+(?:setuju|relate|ngerasa\\s+sama|sama)|siapa\\s+(?:yang\\s+)?(?:setuju|relate|sama)|kalian\\s+tim\\s+(?:mana|yang\\s+mana)|(?:ada\\s+)?yang\\s+pernah\\s+ngalamin(?:\\s+juga)?)(?:\\s+(?:sih|nih|dong|deh|ya|kah|guys|gaes|kak|bang|semua))*\\s*\\?+[\\s!?.]*$`,
);
const ID_BAIT_ANY = re(
  [
    `(?:tulis|tulisin|share|bagikan|bagiin|drop|ceritain|ceritakan|kasih\\s+tau|komen(?:tar)?(?:in)?)\\s+(?:\\S+\\s+){0,3}?di\\s+kolom\\s+komentar`,
    `(?:komen|komentar|tulis)\\s+di\\s+bawah`,
    `(?:yuk|ayo|mari)\\s+(?:kita\\s+)?diskusi(?:kan)?`,
    `drop\\s+(?:pendapat|opini|thoughts)\\s+(?:kalian|kamu|lo)`,
    `jangan\\s+lupa\\s+(?:like|follow|share|subscribe|retweet|rt)`,
    `follow\\s+(?:aku|gue|saya)\\s+(?:untuk|buat)\\s+(?:info|konten)`,
  ]
    .map((s) => `${B}${s}${E}`)
    .join('|'),
);

// Vague attribution. "Menurut penelitian Harvard" or "penelitian kami" name a source, so they pass.
const MENURUT = re(
  `${B}menurut\\s+(?:(?:para|banyak|beberapa|sejumlah|kebanyakan)\\s+)?(?:ahli|pakar|pengamat|peneliti|ilmuwan|penelitian|studi|riset|kajian|survei|sumber)${E}(?!\\s+(?:kami|kita|saya|gue|gua|gw|aku|mereka|ini|itu|tersebut|tadi|dia|beliau|dari|di|asal|yang\\s+(?:dirilis|diterbitkan|dipublikasikan|dilakukan)|terbaru\\s+dari)${E})`,
);
const ID_VAGUE = re(
  [
    `(?:para|banyak|beberapa|sejumlah)\\s+(?:ahli|pakar|pengamat|peneliti|ilmuwan)\\s+(?:yang\\s+)?(?:menyatakan|mengatakan|sepakat|berpendapat|menilai|menyebut(?:kan)?|meyakini|percaya|setuju|memperingatkan|menemukan)`,
    `kata\\s+(?:para\\s+)?(?:ahli|pakar)`,
    `(?:(?:banyak|beberapa|sejumlah|berbagai)\\s+)?(?:penelitian|studi|riset|kajian|survei)\\s+(?:(?:terbaru|terkini|ilmiah|terdahulu|sebelumnya)\\s+)?(?:menunjukkan|membuktikan|menyebutkan|mengatakan|menemukan|mengungkapkan|menyimpulkan)`,
    `banyak\\s+kalangan\\s+(?:berpendapat|menilai|percaya|meyakini|menganggap)`,
    `komunitas\\s+ilmiah\\s+(?:sepakat|setuju|meyakini)`,
    `banyak\\s+yang\\s+(?:percaya|meyakini|berpendapat)\\s+bahwa`,
  ]
    .map((s) => `${B}${s}${E}`)
    .join('|'),
);

function vagueHits(ctx: ScanContext): Hit[] {
  const { prose, text } = ctx;
  // A capitalised name right after "menurut penelitian" makes it specific.
  const named = (end: number) => {
    const next = /^\s+(\S)/u.exec(text.slice(end, end + 4));
    return !!next && isUpper(next[1]);
  };
  return [...reHits(MENURUT, prose, (_s, end) => !named(end)), ...reHits(ID_VAGUE, prose)].sort((a, b) => a.start - b.start);
}

// ---------------------------------------------------------------- vocabulary

const BUZZWORDS: WordRow[] = [
  ['krusial', 'krusial'],
  ['esensial', 'esensial'],
  ['signifikan', 'signifikan(?:si)?(?!\\s+secara\\s+statistik)'],
  ['holistik', 'holistik'],
  ['komprehensif', 'komprehensif'],
  ['inovatif', 'inovatif'],
  ['transformatif', 'transformatif|transformasi\\s+digital'],
  ['lanskap', '(?<!(?:fotografi|foto|lukisan)\\s)lanskap'],
  ['ekosistem', 'ekosistem(?!\\s+(?:laut|hutan|alam|terumbu|sungai|pesisir|mangrove|danau|rawa)\\b)'],
  [
    'perjalanan',
    'perjalanan(?:-?nya)?\\s+(?:karier|karir|bisnis|hidup|kehidupan|menuju|membangun|transformasi|digital|startup|belajar|spiritual|sukses|inovasi|pertumbuhan)',
    '"perjalanan" (figurative)',
  ],
  ['paradigma', 'paradigma'],
  ['sinergi', 'sinergi|bersinergi|sinergis'],
  ['kolaboratif', 'kolaboratif'],
  ['dinamika', 'dinamika'],
  ['kompleksitas', 'kompleksitas'],
];

const ID_VERBS: WordRow[] = [
  ['menavigasi', 'menavigasi|dinavigasi'],
  ['memanfaatkan', 'memanfaatkan|dimanfaatkan|manfaatkan'],
  ['menyoroti', 'menyoroti|disoroti|menyorot'],
  ['menggarisbawahi', 'menggarisbawahi|digarisbawahi'],
  ['merupakan', 'merupakan'],
  ['memfasilitasi', 'memfasilitasi|difasilitasi'],
  ['mengoptimalkan', 'mengoptimalkan|dioptimalkan|optimalisasi'],
  ['mengimplementasikan', 'mengimplementasikan|diimplementasikan'],
  ['mengedepankan', 'mengedepankan|dikedepankan'],
  ['merealisasikan', 'merealisasikan|direalisasikan'],
  ['menyelami', 'menyelami'],
  ['berkontribusi', 'berkontribusi|memberikan\\s+kontribusi'],
];

const ID_PHRASES: WordRow[] = [
  ['adalah-sebuah', 'adalah\\s+sebuah', '"adalah sebuah"'],
  [
    'era',
    'di\\s+era\\s+(?:\\p{L}+\\s+){0,3}?(?:ini|sekarang|saat\\s+ini)|seiring\\s+(?:dengan\\s+)?(?:perkembangan|berjalannya|kemajuan)\\s+(?:zaman|waktu|teknologi)|dalam\\s+(?:era|konteks|dunia)\\s+(?:\\p{L}+\\s+){1,2}?yang\\s+(?:semakin|terus|kian)',
    '"di era digital ini"',
  ],
  ['dalam-hal-ini', 'dalam\\s+hal\\s+ini', '"dalam hal ini"'],
  ['keseluruhan', 'secara\\s+keseluruhan|sebagai\\s+kesimpulan|dapat\\s+disimpulkan(?:\\s+bahwa)?', '"secara keseluruhan"'],
  ['mari-kita', 'mari(?:lah)?\\s+kita', '"mari kita"'],
  ['penting-dicatat', 'penting\\s+untuk\\s+(?:dicatat|diingat|diketahui|dipahami|dicermati|digarisbawahi)', '"penting untuk dicatat"'],
  ['perlu-diingat', 'perlu\\s+(?:diingat|dicatat|diketahui|dipahami|kita\\s+sadari)(?:\\s+bahwa)?', '"perlu diingat"'],
  [
    'dipungkiri',
    '(?:tidak|tak)\\s+(?:dapat|bisa)\\s+dipungkiri|dapat\\s+(?:dilihat|dipahami)\\s+bahwa|sudah\\s+jelas\\s+bahwa|tidak\\s+perlu\\s+dikatakan|satu\\s+hal\\s+yang\\s+(?:pasti|jelas)',
    '"tidak dapat dipungkiri"',
  ],
  [
    'peran',
    'memainkan\\s+peran|berperan\\s+(?:sangat\\s+)?(?:penting|besar|krusial|vital|kunci)|memiliki\\s+peran\\s+(?:yang\\s+)?(?:sangat\\s+)?(?:penting|besar|krusial|vital|kunci)',
    '"memainkan peran"',
  ],
  ['berfungsi-sebagai', 'berfungsi\\s+sebagai|berperan\\s+sebagai', '"berfungsi sebagai"'],
  [
    'dalam-rangka',
    'dalam\\s+rangka|dalam\\s+upaya|guna\\s+(?:meningkatkan|mendukung|mewujudkan|memastikan|mencapai|memperkuat)',
    '"dalam rangka"',
  ],
  [
    'dampak',
    'memberikan\\s+dampak\\s+(?:yang\\s+)?(?:positif|signifikan|besar|nyata)|memiliki\\s+komitmen|memiliki\\s+potensi\\s+(?:yang\\s+)?besar|(?:tidak|tak)\\s+bisa\\s+dipandang\\s+sebelah\\s+mata|menjadi\\s+landasan|membangun\\s+sinergi',
    '"memberikan dampak positif"',
  ],
  ['pair', 'tantangan\\s+dan\\s+peluang|kelebihan\\s+dan\\s+kekurangan|di\\s+satu\\s+sisi', '"tantangan dan peluang"'],
  ['pada-dasarnya', 'pada\\s+(?:intinya|dasarnya)|secara\\s+fundamental|intinya\\s+adalah', '"pada dasarnya"'],
  ['meskipun-demikian', '(?:meskipun|walaupun|namun)\\s+demikian|ada\\s+baiknya', '"meskipun demikian"'],
];

// Formal connectives, flagged unless the reply is formal throughout.
const CONNECTIVES: [key: string, source: string, label: string][] = [
  ['selain-itu', 'selain\\s+itu', '"Selain itu,"'],
  ['oleh-karena-itu', 'oleh\\s+(?:karena|sebab)\\s+itu', '"Oleh karena itu,"'],
  ['dengan-demikian', 'dengan\\s+demikian', '"Dengan demikian,"'],
  ['di-sisi-lain', 'di\\s+sisi\\s+lain', '"Di sisi lain,"'],
  ['menariknya', 'menariknya(?=\\s*,)', '"Menariknya,"'],
  ['tak-kalah-penting', '(?:tak|tidak)\\s+kalah\\s+penting(?:nya)?', '"tak kalah penting"'],
];

// ---------------------------------------------------------------- structure

const NOT_ONLY = re(`${B}(?:tidak|tak|bukan)\\s+(?:hanya|saja)\\s+[^.!?\\n]{1,100}?${B}(?:tetapi|tapi|namun|melainkan)\\s+juga${E}`);
const NOT_MERELY = re(
  `${B}bukan\\s+(?:sekadar|sekedar|semata(?:-mata)?)\\s+[^.!?\\n]{1,80}?(?:,\\s*)?${B}(?:melainkan|tetapi|tapi|namun)${E}`,
);
const TACK_ON = re(
  `,\\s+(?:yang\\s+)?(?:menyoroti|menggarisbawahi|mencerminkan|menegaskan|menandakan|menandai|menjadikannya|memperkuat|membuktikan|menunjukkan\\s+betapa|sekaligus\\s+(?:menunjukkan|menegaskan|memperkuat|membuktikan|menjadikan))${E}`,
);
const RHETORICAL_QA = re(
  `(?<=^|[.!?\\n]\\s*)(?:(?:dan|tapi|terus|nah)\\s+)?(?:hasilnya|masalahnya|kuncinya|intinya|caranya|alasannya|bedanya|akibatnya|dampaknya|jawabannya|rahasianya|solusinya|ujung-ujungnya|faktanya|yang\\s+terjadi|yang\\s+menarik)\\?(?=\\s+\\S)|${B}kenapa\\?\\s+karena${E}`,
);
const NOMINAL = re(
  `${B}(?:melakukan|dilakukannya)\\s+(?:implementasi|evaluasi|analisis|analisa|pengecekan|pemeriksaan|perbaikan|peningkatan|pengembangan|penerapan|pembahasan|pengujian|pembaruan|perubahan|penyesuaian|pengamatan|sosialisasi|koordinasi|kolaborasi|komunikasi|pelatihan|penelitian|riset|review|monitoring)${E}`,
);
const HAL_INI = re(`(?<!dalam\\s+)${B}hal\\s+(?:ini|tersebut)${E}`);
const ANDA = re(`${B}anda(?:lah|kah|pun)?${E}`);
const YANG_MANA = re(`,\\s*yang\\s+mana${E}(?!\\s*\\?)`);

// "di mana" as a relative pronoun ("sistem di mana setiap anggota ..."). Questions,
// places and "tahu di mana" are fine.
const DI_MANA = re(`${B}di\\s?mana${E}(?!-)`);
const DI_MANA_NEXT_OK = new Set(['pun', 'saja', 'aja', 'lagi', 'sih', 'ya', 'tuh', 'nih', 'kah', 'coba', 'mana']);
const DI_MANA_PREV_OK = new Set(
  (
    'tahu tau tanya nanya nanyain lihat liat cari nyari mencari ingat inget lupa bingung cek ngecek tunjukin tunjukkan ' +
    'jelasin jelaskan tentukan menentukan mikir pikir paham ngerti entah dari tempat kota daerah lokasi negara rumah ' +
    'kantor wilayah ruang ruangan desa kampung situs kafe cafe toko sekolah kampus provinsi pulau titik posisi halaman ' +
    'folder server region'
  ).split(' '),
);

function diManaHits(ctx: ScanContext): Hit[] {
  const { prose } = ctx;
  const sentences = sentenceSpans(prose);
  return reHits(DI_MANA, prose, (start, end) => {
    const s = sentences.find((x) => x.start <= start && start < x.end);
    if (!s || /\?[\s"')\]]*$/u.test(prose.slice(s.start, s.end))) return false;
    const next = words(prose.slice(end, end + 20))[0];
    if (!next || !/^\s+\p{L}/u.test(prose.slice(end, end + 3)) || DI_MANA_NEXT_OK.has(next)) return false;
    const before = prose.slice(s.start, start);
    const prev = words(before).pop();
    if (!prev) return false;
    return /,\s*$/u.test(before) || !DI_MANA_PREV_OK.has(prev);
  });
}

const BUZZ_HINT = 'Swap the buzzword for the concrete fact, or a plain everyday word.';
const VERB_HINT = 'Use the plain verb (pakai, nunjukin, bantu, jalanin, bikin) or restructure.';
const PHRASE_HINT = 'Cut the stock phrase and say the specific thing.';

export const ID_RULES: SlopRule[] = [
  {
    id: 'id.chat.opener',
    lang: 'id',
    kind: 'phrase',
    severity: 'hard',
    label: 'chat opener',
    hint: 'Cut the empty praise opener and start with the actual point.',
    match: (ctx) => openerHits(ctx, ID_OPENERS),
  },
  {
    id: 'id.chat.closer',
    lang: 'id',
    kind: 'phrase',
    severity: 'hard',
    label: 'chat closer',
    hint: 'Cut the sign-off ("Semoga bermanfaat") and end on the last real sentence.',
    match: ID_CLOSER,
  },
  {
    id: 'id.chat.ai',
    lang: 'id',
    kind: 'phrase',
    severity: 'hard',
    label: 'chat artifact',
    hint: 'Remove the AI self-reference; write as the user.',
    match: ID_AI,
  },
  {
    id: 'id.chat.scaffold',
    lang: 'id',
    kind: 'phrase',
    severity: 'hard',
    label: 'chat artifact',
    hint: 'Remove the preamble ("Berikut adalah ...") or label; output only the reply itself.',
    match: scaffoldHits,
  },
  {
    id: 'id.bait.closer',
    lang: 'id',
    kind: 'pattern',
    severity: 'hard',
    label: 'engagement bait',
    hint: 'Cut the tacked-on "Gimana menurut kalian?"; end on the point, or ask one specific question.',
    match: (ctx) => closingHits(ctx, ID_BAIT_CLOSER),
  },
  {
    id: 'id.bait.comments',
    lang: 'id',
    kind: 'phrase',
    severity: 'hard',
    label: 'engagement bait',
    hint: 'Cut the call for comments, likes or follows.',
    match: ID_BAIT_ANY,
  },
  {
    id: 'id.attribution.vague',
    lang: 'id',
    kind: 'phrase',
    severity: 'hard',
    label: 'vague attribution',
    hint: 'Name the source if the user gave one; otherwise say it as their own view. Never invent a citation.',
    match: vagueHits,
  },
  ...wordRules('id', 'vocab', BUZZWORDS, BUZZ_HINT),
  ...wordRules('id', 'verb', ID_VERBS, VERB_HINT),
  ...wordRules('id', 'phrase', ID_PHRASES, PHRASE_HINT, { kind: 'phrase' }),
  ...CONNECTIVES.map(
    ([key, source, label]): SlopRule => ({
      id: `id.connective.${key}`,
      lang: 'id',
      kind: 'phrase',
      severity: 'soft',
      label,
      hint: 'Use a casual connector (juga, jadi, tapi, terus) or none.',
      match: unlessFormal(re(`${B}${source}${E}`)),
    }),
  ),
  {
    id: 'id.register.anda',
    lang: 'id',
    kind: 'word',
    severity: 'soft',
    label: 'formal "Anda" in a casual reply',
    hint: 'Use the casual pronoun the reply already uses (kamu, lo) or drop the pronoun.',
    match: (ctx) => (ctx.register === 'casual' ? reHits(ANDA, ctx.prose) : []),
  },
  {
    id: 'id.contrast.tidak-hanya',
    lang: 'id',
    kind: 'structure',
    severity: 'soft',
    label: '"tidak hanya \u{2026} tetapi juga"',
    hint: 'Make both points plainly with "dan" or "juga".',
    match: NOT_ONLY,
  },
  {
    id: 'id.contrast.bukan-sekadar',
    lang: 'id',
    kind: 'structure',
    severity: 'soft',
    label: '"bukan sekadar \u{2026} melainkan"',
    hint: 'Say what it is directly instead of correcting a claim nobody made.',
    match: NOT_MERELY,
  },
  {
    id: 'id.structure.di-mana',
    lang: 'id',
    kind: 'structure',
    severity: 'soft',
    label: '"di mana" as a relative clause',
    hint: 'Use "yang" or split the sentence; keep "di mana" for real places and questions.',
    match: diManaHits,
  },
  {
    id: 'id.structure.yang-mana',
    lang: 'id',
    kind: 'structure',
    severity: 'soft',
    label: '"yang mana" as a relative clause',
    hint: 'Use "yang" or start a new sentence.',
    match: YANG_MANA,
  },
  {
    id: 'id.structure.nominal',
    lang: 'id',
    kind: 'structure',
    severity: 'soft',
    label: '"melakukan" + noun',
    hint: 'Use the verb itself: "mengevaluasi", not "melakukan evaluasi".',
    match: NOMINAL,
  },
  {
    id: 'id.structure.tack-on',
    lang: 'id',
    kind: 'structure',
    severity: 'soft',
    label: 'tack-on clause',
    hint: 'End the sentence before the ", menyoroti ..." clause, or give that claim its own concrete sentence.',
    match: TACK_ON,
  },
  {
    id: 'id.structure.hal-ini',
    lang: 'id',
    kind: 'phrase',
    severity: 'soft',
    label: '"hal ini"',
    hint: 'Say what "this" is, or just use "ini".',
    match: HAL_INI,
    strictOnly: true,
  },
  {
    id: 'id.structure.qa',
    lang: 'id',
    kind: 'structure',
    severity: 'soft',
    label: '"Hasilnya? \u{2026}"',
    hint: 'State the point directly instead of asking and answering your own question.',
    match: RHETORICAL_QA,
    strictOnly: true,
  },
];
