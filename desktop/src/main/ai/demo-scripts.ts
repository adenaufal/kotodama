// Canned answers for the offline demo (KOTODAMA_DEMO=1), one script per demo
// post in main/demo-data.ts, matched on the post's text. Rara's post follows
// design/prototype/desk.html. Each 3-draft answer has one draft whose first
// version carries slop tells (`slop`), so the anti-slop pass has something
// visible to fix; the demo rewrite swaps in `text`.

export interface DemoNote {
  /** 'text' quotes the focal post; 'parent' notes the post it replies to, only when the user wrote that post. */
  kind: 'text' | 'parent';
  quote?: string;
  title: string;
  body: string;
}

export interface DemoDraft {
  /** The clean draft. */
  text: string;
  note: string;
  /** The same draft with slop tells: what the "model" sends first. */
  slop?: string;
  /** A note that fits better when the intent matches. */
  noteIf?: { intent: RegExp; note: string };
}

export interface DemoSample {
  text: string;
  highlight: string;
}

export interface DemoScript {
  key: string;
  match: RegExp;
  lang: 'en' | 'id';
  gist: string;
  tone: string;
  notes: DemoNote[];
  /** The note on the first attached image. */
  image?: { title: string; body: string };
  /** Three drafts; one carries `slop`. */
  drafts: DemoDraft[];
  /** Replacements for Rewrite, each with `slop`. */
  more: DemoDraft[];
  sample?: Record<'en' | 'id', DemoSample>;
}

const DASH = '\u{2014}';

export const DEMO_SCRIPTS: DemoScript[] = [
  {
    key: 'rara',
    match: /AI reply tools keep failing/i,
    lang: 'en',
    gist: 'Reply tools fail because they answer the last post and ignore the thread around it.',
    tone: 'dry, a little wry',
    notes: [{ kind: 'text', quote: 'they read the post, not the conversation', title: "Rara's point", body: 'Tools answer the last post and miss the thread around it.' }],
    image: { title: 'The screenshot', body: 'A "great point!!" reply four seconds after a seven-post thread. That\'s the joke.' },
    drafts: [
      {
        text: 'Agreed. The last post is usually the least informative part of a thread. What worked for us: read the whole thread and the screenshots first, show that reading, then draft. Wrong reading, wrong reply.',
        note: "Shares what worked, no pitch. Keeps Rara's dry tone.",
        noteIf: { intent: /jualan|jual|pitch|promo|sell|iklan/i, note: "No product pitch, as you asked. Keeps Rara's dry tone." },
      },
      {
        slop: `Great point! This is a game-changer ${DASH} once a tool reads the whole thread and the screenshots, the replies finally sound like they were part of the conversation.`,
        text: 'Same thing we saw. Once the tool read the whole thread and the screenshots, the replies stopped sounding like they had skipped it.',
        note: 'Your experience in two sentences, no pitch.',
      },
      {
        text: 'Small thing: on X, half the context is in the screenshots. A tool that skips the image is replying to a different post.',
        note: 'Picks up the screenshot. The shortest of the three.',
      },
    ],
    more: [
      {
        slop: `Absolutely! In today's fast-paced world, reading the full context is crucial ${DASH} the screenshot says it all.`,
        text: 'The screenshot says it: four seconds is not enough time to have read seven posts.',
        note: 'Plays off the screenshot, dry like the post.',
      },
    ],
    sample: {
      en: {
        text: "Same lesson here. What worked for us: read the whole thread and the screenshots before drafting. Otherwise you're answering a post nobody wrote.",
        highlight: "Otherwise you're answering a post nobody wrote.",
      },
      id: {
        text: 'Sama. Yang berhasil buat kami: baca thread sama screenshot-nya dulu, baru nulis. Kalau nggak, lo jawab post yang nggak pernah ada.',
        highlight: 'lo jawab post yang nggak pernah ada',
      },
    },
  },
  {
    key: 'lukman',
    match: /campur Indo-Inggris/i,
    lang: 'id',
    gist: 'Lukman asks whether Kotodama can read threads that mix Indonesian and English, like half of their timeline.',
    tone: 'casual, curious',
    notes: [
      { kind: 'text', quote: 'thread yang campur Indo-Inggris', title: 'The ask', body: 'Lukman wants to know if Kotodama reads threads that mix Indonesian and English.' },
      { kind: 'parent', title: 'Your post', body: 'This is a reply to your post about reading the whole thread before drafting.' },
    ],
    drafts: [
      {
        text: 'Bisa. Kotodama baca seluruh thread dulu, termasuk yang campur Indo-Inggris, terus balasannya ngikutin bahasa post-nya. Post campur, balasannya juga campur.',
        note: 'Answers the question first, then says how it works.',
      },
      {
        slop: `Pertanyaan bagus! Tentu saja bisa ${DASH} Kotodama dirancang untuk memahami thread multibahasa secara mendalam. Semoga membantu!`,
        text: 'Bisa kok. Thread campuran tetap dibaca utuh, dan balasannya ikut bahasa post yang lo balas.',
        note: 'Shorter, same answer.',
      },
      {
        text: 'Bisa. Coba buka satu thread dari timeline lo, liat bacaannya di samping, baru nilai sendiri.',
        note: 'Invites Lukman to try it on a real thread.',
      },
    ],
    more: [
      {
        slop: `Terima kasih atas pertanyaannya! Fitur ini sangat penting di era digital saat ini ${DASH} silakan dicoba!`,
        text: 'Bisa, dan nggak perlu milih bahasa dulu. Dia ngikutin bahasa post yang lagi lo balas.',
        note: "Adds that there's no setting to change.",
      },
    ],
    sample: {
      en: {
        text: 'Yes. It reads the whole thread first, mixed Indonesian and English included, and replies in the language of the post.',
        highlight: 'replies in the language of the post',
      },
      id: {
        text: 'Bisa. Thread-nya dibaca utuh dulu, campuran Indo-Inggris juga, terus balasannya ikut bahasa post-nya.',
        highlight: 'Thread-nya dibaca utuh dulu',
      },
    },
  },
  {
    key: 'dimas',
    match: /Electron vs Tauri/i,
    lang: 'id',
    gist: 'Dimas is comparing Electron and Tauri for an internal app and found the RAM gap on Windows is small.',
    tone: 'matter-of-fact',
    notes: [
      { kind: 'text', quote: 'RAM-nya ternyata beda tipis', title: 'The finding', body: 'On Windows the RAM difference between Electron and Tauri turned out small.' },
      { kind: 'text', quote: 'buat app internal', title: 'The context', body: 'An internal tool, not a product for the public.' },
    ],
    drafts: [
      {
        text: 'Sama, di kami juga beda tipis. Yang akhirnya bikin balik ke Electron justru quirk WebView2, bukan RAM.',
        note: 'Shares what you saw, without starting a framework fight.',
      },
      {
        slop: `Insight yang sangat menarik! Di era digital saat ini, memilih framework yang tepat sangatlah krusial ${DASH} semoga sukses!`,
        text: 'Kalau RAM-nya mirip, coba bandingin waktu startup sama ukuran installer. Buat app internal, dua itu yang biasanya kerasa.',
        note: 'Adds two things worth measuring.',
      },
      {
        text: 'Buat app internal, gue lebih liat siapa yang maintain nanti. Tim lo lebih nyaman di Rust atau di Node?',
        note: 'Asks one question back.',
      },
    ],
    more: [
      {
        slop: `Wah, ini benar-benar game-changer! Perbandingan yang sangat komprehensif ${DASH} terima kasih sudah berbagi!`,
        text: 'Beda RAM tipis, jadi yang nentuin mungkin tooling. Lo udah coba auto-update di dua-duanya?',
        note: 'Moves to the next thing that decides it.',
      },
    ],
    sample: {
      en: {
        text: 'Same result here. The RAM gap was small; what decided it for us was how much time the WebView2 quirks ate.',
        highlight: 'what decided it for us',
      },
      id: {
        text: 'Sama, beda RAM-nya tipis. Yang akhirnya nentuin buat kami justru quirk WebView2, bukan RAM.',
        highlight: 'justru quirk WebView2, bukan RAM',
      },
    },
  },
  {
    key: 'nadia',
    match: /Low-effort replies/i,
    lang: 'en',
    gist: "The problem isn't people who reply a lot, it's replies that say nothing.",
    tone: 'blunt, a little impatient',
    notes: [
      { kind: 'text', quote: 'Low-effort replies are', title: 'The point', body: 'Nadia separates replying often from replying with nothing to say.' },
      { kind: 'text', quote: 'Say one specific thing, or keep scrolling', title: 'The bar', body: 'One specific thing per reply, or no reply at all.' },
    ],
    drafts: [
      {
        text: 'Agreed, and specific is cheaper than it sounds. One number, one example, or one question about their actual post usually clears the bar.',
        note: 'Agrees, then adds a practical way to clear the bar.',
      },
      {
        slop: `Absolutely! This is such an important reminder ${DASH} in today's fast-paced world, meaningful engagement is truly a game-changer.`,
        text: "A quick test: if the reply would fit under any other post, it isn't specific enough.",
        note: 'Turns the point into a test people can use.',
      },
      {
        text: 'Most low-effort replies come from rushing, not from not caring. Reading the thread before typing fixes half of them.',
        note: 'Adds a cause, no pitch.',
      },
    ],
    more: [
      {
        slop: `Couldn't agree more! Quality over quantity is key ${DASH} let's all strive to add real value to every conversation.`,
        text: "The specific reply also gets read more. People skim past the fifth 'so true'.",
        note: 'Gives a reason the bar pays off.',
      },
    ],
    sample: {
      en: {
        text: "Agreed. A small test before replying: would this reply fit under any other post? If yes, it isn't specific enough.",
        highlight: 'would this reply fit under any other post?',
      },
      id: {
        text: 'Setuju. Tes kecil sebelum balas: kalau balasannya cocok ditaruh di post mana aja, berarti belum spesifik.',
        highlight: 'kalau balasannya cocok ditaruh di post mana aja',
      },
    },
  },
  {
    key: 'fajar',
    match: /100 user pertama/i,
    lang: 'id',
    gist: 'The opener of a short thread on why local products struggle to reach their first 100 users, drawn from three failed launches.',
    tone: 'candid, reflective',
    notes: [
      { kind: 'text', quote: 'susah dapet 100 user pertama', title: 'The question', body: 'Why local products struggle to reach their first 100 users.' },
      { kind: 'text', quote: 'dari tiga kali gagal launch', title: 'The source', body: 'Fajar is writing from three launches that failed, not from theory.' },
    ],
    drafts: [
      {
        text: 'Ditunggu lanjutannya. Di kami, 100 user pertama datang dari balas thread orang, bukan dari launch. Pelan, tapi yang datang beneran pakai.',
        note: 'Adds your own data point before the thread lands.',
      },
      {
        slop: `Thread yang sangat insightful! Di era digital ini, membangun produk lokal memang penuh tantangan ${DASH} semoga sukses selalu!`,
        text: 'Penasaran sama launch ketiga. Apa yang beda dari dua yang pertama?',
        note: 'Asks about the part people will want to read.',
      },
      {
        text: 'Bookmark dulu. Yang paling susah dari 100 user pertama itu nemu 10 yang beneran butuh.',
        note: 'Short, adds one view.',
      },
    ],
    more: [
      {
        slop: `Mantap sekali! Ini adalah pelajaran yang sangat berharga bagi kita semua ${DASH} terima kasih sudah berbagi!`,
        text: 'Gagal tiga kali terus masih mau nulis thread-nya, itu langka. Ditunggu bagian yang paling bikin nyesel.',
        note: 'Credits the honesty, asks for the hard part.',
      },
    ],
  },
  {
    key: 'sekar',
    match: /local AI tools for drafting/i,
    lang: 'en',
    gist: 'Sekar asks who drafts with local AI tools, since anything past 8B is too slow for them.',
    tone: 'practical, curious',
    notes: [
      { kind: 'text', quote: 'Anyone using local AI tools for drafting?', title: 'The ask', body: 'An open question to anyone drafting with local models.' },
      { kind: 'text', quote: 'Latency still kills it for me past 8B', title: 'The catch', body: 'Above 8B parameters the wait is too long for Sekar to draft with.' },
    ],
    drafts: [
      {
        text: 'Same wall here. For short replies the wait matters more than the last bit of quality, so a small fast model plus a good read of the thread wins.',
        note: 'Answers from experience, no pitch.',
      },
      {
        slop: `Great question! Local AI is truly a game-changer ${DASH} but latency remains a crucial challenge in today's landscape.`,
        text: 'Past 8B it is slow for us too. What helped: a small local model for the first pass, the bigger one only for the final draft.',
        note: 'Gives one setup that works.',
      },
      {
        text: 'Which hardware? On a laptop GPU, 8B is about where it stops feeling instant.',
        note: 'Asks one question back.',
      },
    ],
    more: [
      {
        slop: `Absolutely love this question! Local models are the future ${DASH} it's only a matter of time before latency is solved.`,
        text: 'Depends on the job. For a two-line reply, a 3B model that answers in a second beats an 8B one you wait on.',
        note: 'A practical take on the size trade-off.',
      },
    ],
  },
  {
    key: 'zhafir',
    match: /dipakai di Windows/i,
    lang: 'id',
    gist: 'Zhafir asks you directly whether Kotodama works on Windows yet, to use it on work threads.',
    tone: 'casual, eager',
    notes: [
      { kind: 'text', quote: 'udah bisa dipakai di Windows belum?', title: 'The ask', body: 'A direct question to you: does Kotodama run on Windows yet?' },
      { kind: 'text', quote: 'buat balas thread kerjaan', title: 'The use', body: 'Zhafir wants it for replying to work threads.' },
    ],
    drafts: [
      {
        text: 'Udah. Versi Windows baca thread lengkap plus gambarnya dulu, baru bikin draft. Tombol Post-nya tetap lo yang pencet.',
        note: 'Answers yes and says what it does.',
      },
      {
        slop: `Terima kasih atas pertanyaannya! Tentu saja Kotodama sudah tersedia di Windows ${DASH} semoga bermanfaat untuk pekerjaan Anda!`,
        text: 'Udah bisa. Coba aja buat thread kerjaan, terus kabarin bagian mana yang masih kaku.',
        note: 'Short yes, asks for feedback.',
      },
      {
        text: 'Bisa. Buat thread kerjaan, pasang voice yang agak formal dulu biar nadanya pas sama kantor lo.',
        note: 'Adds one setup tip for work threads.',
      },
    ],
    more: [
      {
        slop: `Halo! Kabar baiknya, Kotodama kini hadir di Windows ${DASH} solusi lengkap untuk semua kebutuhan balasan Anda!`,
        text: 'Udah ada. Kalau thread kerjaannya campur Indo-Inggris juga aman, dia ikut bahasa post-nya.',
        note: 'Yes, plus the mixed-language detail.',
      },
    ],
  },
  {
    key: 'ayu',
    match: /Design systems are a product/i,
    lang: 'en',
    gist: 'A design system only lasts if someone keeps owning its upkeep after the launch.',
    tone: 'firm, matter-of-fact',
    notes: [
      { kind: 'text', quote: 'a product, not a project', title: 'The point', body: 'Ayu treats a design system as something maintained for good, not built once.' },
      { kind: 'text', quote: 'Somebody has to own the boring parts', title: 'The catch', body: 'The unglamorous upkeep is what goes unowned.' },
    ],
    drafts: [
      {
        text: 'Agreed. The boring parts are where it breaks: docs, deprecations, saying no to one-off variants. If nobody owns those, the system quietly forks.',
        note: 'Agrees and names the boring parts.',
      },
      {
        slop: `This is so true! Design systems are a game-changer ${DASH} they truly elevate collaboration and foster consistency across teams.`,
        text: 'The components are rarely the problem. Deprecations are: if nobody owns them, old variants never go away.',
        note: 'Adds the part that usually goes unowned.',
      },
      {
        text: 'Who owns it on your team, design or engineering? That split decides a lot.',
        note: 'Asks one question back.',
      },
    ],
    more: [
      {
        slop: `Absolutely! Ownership is key ${DASH} without it, even the most robust design system will inevitably crumble.`,
        text: "Product also means it has users. If the teams using it can't file a bug and see it fixed, they stop using it.",
        note: "Extends 'product' to the people using it.",
      },
    ],
  },
];

/** Try it, for a sample no script knows. */
export const GENERIC_SAMPLE: Record<'en' | 'id', DemoSample> = {
  en: { text: "Fair point. The part I'd add: it depends on who's reading.", highlight: "it depends on who's reading" },
  id: { text: 'Setuju sebagian. Yang pengen gue tambahin: tergantung siapa yang baca.', highlight: 'tergantung siapa yang baca' },
};

/** For any other post, by language. The text note quotes the post's opening words. */
export const GENERIC_SCRIPTS: Record<'en' | 'id', DemoScript> = {
  en: {
    key: 'generic-en',
    match: /[\s\S]/,
    lang: 'en',
    gist: '',
    tone: 'plain, conversational',
    notes: [{ kind: 'text', title: 'The point', body: 'The claim the rest of the post builds on.' }],
    drafts: [
      { text: 'Curious what got you here. Was there one project or thread that made it click?', note: 'Asks one question back.' },
      {
        slop: `Great point! This is a game-changer ${DASH} thanks for sharing!`,
        text: "Mostly agree. The part I'd add: it depends a lot on who's reading.",
        note: 'Agrees with one caveat.',
      },
      { text: 'Saving this one. Would read the longer version with an example.', note: 'Short and honest.' },
    ],
    more: [
      {
        slop: `Absolutely! This resonates deeply ${DASH} so important in today's world.`,
        text: "Fair. Do you have an example where it didn't hold?",
        note: 'Pushes back with a question.',
      },
    ],
    sample: GENERIC_SAMPLE,
  },
  id: {
    key: 'generic-id',
    match: /[\s\S]/,
    lang: 'id',
    gist: '',
    tone: 'santai, ngobrol',
    notes: [{ kind: 'text', title: 'The point', body: 'The claim the rest of the post builds on.' }],
    drafts: [
      { text: 'Penasaran, ini dari pengalaman sendiri atau dari yang lo liat di tim lain?', note: 'Asks one question back.' },
      {
        slop: `Insight yang sangat menarik! Terima kasih sudah berbagi ${DASH} semoga bermanfaat!`,
        text: 'Setuju sebagian. Yang pengen gue tau: contoh nyatanya kayak gimana?',
        note: 'Agrees in part, asks for an example.',
      },
      { text: 'Simpan dulu. Kalau ada versi panjangnya, mau baca.', note: 'Short and honest.' },
    ],
    more: [
      {
        slop: `Tentu saja! Ini sangat penting di era digital saat ini ${DASH} mantap!`,
        text: 'Masuk akal. Ada kasus yang hasilnya beda nggak?',
        note: 'Pushes back with a question.',
      },
    ],
    sample: GENERIC_SAMPLE,
  },
};

/** What "Learn from my posts" proposes in the demo (design/prototype/voices.html). */
export const DEMO_VOICE = {
  name: 'Builder, bilingual',
  description: 'Builder in Jakarta who answers in a sentence or two. Switches between Indonesian and English mid-sentence. Plain claims, real numbers, no hype.',
  tone: { formality: 20, humor: 50, technical: 55, empathy: 60, energy: 35, authenticity: 90 },
  leanOn: ['setuju, tapi', 'small thing:', 'jujur'],
  neverSay: ['game-changer', 'insane', 'next level', "Let's dive in"],
  habit: 'avoid hype words',
};
