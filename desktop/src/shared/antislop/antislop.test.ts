import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  SOFT_THRESHOLD,
  autofix,
  detectLang,
  needsRewrite,
  promptRules,
  rewriteBrief,
  scanSlop,
  toMarks,
  type ScanOptions,
  type SlopFinding,
} from './index';

const EM = '\u{2014}';
const EN_DASH = '\u{2013}';
const ROCKET = '\u{1F680}';

const ruleIds = (text: string, options: ScanOptions = {}) => scanSlop(text, options).map((f) => f.ruleId);
const hardIds = (text: string, options: ScanOptions = {}) =>
  scanSlop(text, options)
    .filter((f) => f.severity === 'hard')
    .map((f) => f.ruleId);

function finding(ruleId: string, severity: 'hard' | 'soft' = 'soft'): SlopFinding {
  return { ruleId, label: ruleId, hint: 'hint', severity, lang: 'en', start: 0, end: 1, match: 'x' };
}

describe('hard tells in English', () => {
  it.each([
    ['Great point! The real issue is onboarding.', 'en.chat.opener'],
    ['Great question! It depends on your churn.', 'en.chat.opener'],
    ['Absolutely! We did the same thing last year.', 'en.chat.opener'],
    ['Certainly, the docs need work.', 'en.chat.opener'],
    ['Love this! We shipped the same flow.', 'en.chat.opener'],
    ['So true. Pricing pages lie.', 'en.chat.opener'],
    ['This is so insightful! The churn part hit home.', 'en.chat.opener'],
    ["You're absolutely right, the cache was the issue.", 'en.chat.opener'],
    ["Couldn't agree more. Ship smaller.", 'en.chat.opener'],
    ['The fix is in the README. I hope this helps!', 'en.chat.closer'],
    ['Let me know if you have any questions.', 'en.chat.closer'],
    ["As an AI, I don't have opinions on pricing.", 'en.chat.ai'],
    ["Sure! Here's a reply you could use: ship it.", 'en.chat.scaffold'],
    [`Onboarding is the real problem ${EM} not pricing.`, 'any.punct.dash'],
    [`Onboarding${EM}not pricing${EM}is the problem.`, 'any.punct.dash'],
    [`We shipped in two weeks ${EN_DASH} mostly nights.`, 'any.punct.dash'],
    ['Pricing is the wrong lever. Thoughts?', 'en.bait.closer'],
    ['Pricing is the wrong lever. What do you think?', 'en.bait.closer'],
    ['Shipping beats planning. Let me know in the comments!', 'en.bait.comments'],
    ['Drop your thoughts below.', 'en.bait.comments'],
    ['90% of startups fail. Let that sink in.', 'en.stock.sink-in'],
    ["Here's the thing: nobody reads the docs.", 'en.stock.heres-the-thing'],
    ['Studies show onboarding matters more than pricing.', 'en.attribution.vague'],
    ['Experts say you should ship weekly.', 'en.attribution.vague'],
    ['But research suggests the opposite.', 'en.attribution.vague'],
  ])('%s', (text, rule) => {
    expect(hardIds(text)).toContain(rule);
  });
});

describe('hard tells in Indonesian', () => {
  it.each([
    ['Wah keren banget! Gue juga pernah nyoba ini di kantor.', 'id.chat.opener'],
    ['Mantap sekali! Ini berguna buat tim kecil.', 'id.chat.opener'],
    ['Setuju sekali! Ini penting buat semua founder.', 'id.chat.opener'],
    ['Sangat setuju! Harga memang bukan masalahnya.', 'id.chat.opener'],
    ['Pertanyaan yang bagus! Jawabannya tergantung churn.', 'id.chat.opener'],
    ['Tentu saja! Gue bisa bantu.', 'id.chat.opener'],
    ['Udah gue coba, ternyata cache-nya yang bikin lambat. Semoga bermanfaat!', 'id.chat.closer'],
    ['Jika ada pertanyaan, jangan ragu untuk bertanya.', 'id.chat.closer'],
    ['Sebagai AI, saya tidak punya pendapat soal ini.', 'id.chat.ai'],
    ['Berikut adalah balasan yang bisa kamu pakai.', 'id.chat.scaffold'],
    [`Pendekatan ini efektif ${EM} terutama di kota besar.`, 'any.punct.dash'],
    ['Harga bukan masalah utamanya. Gimana menurut kalian?', 'id.bait.closer'],
    ['Gue setuju sama thread ini. Setuju nggak?', 'id.bait.closer'],
    ['Tulis pendapat kalian di kolom komentar ya!', 'id.bait.comments'],
    ['Menurut para ahli, onboarding lebih penting dari harga.', 'id.attribution.vague'],
    ['Banyak penelitian menunjukkan retensi lebih penting.', 'id.attribution.vague'],
  ])('%s', (text, rule) => {
    expect(hardIds(text)).toContain(rule);
  });

  it('flags empty praise and exclamation openers, not agreement itself', () => {
    expect(hardIds('Setuju.')).toEqual([]);
    expect(hardIds('Setuju!')).toEqual([]);
    expect(hardIds('Setuju, tapi harganya kemahalan.')).toEqual([]);
    expect(hardIds('Setuju banget, apalagi kalau timnya kecil.')).toEqual([]);
    expect(hardIds('Keren, tapi harganya kemahalan buat UMKM.')).toEqual([]);
    expect(hardIds('Mantap, gue coba ya.')).toEqual([]);
    expect(hardIds('Keren banget!')).toEqual(['id.chat.opener']);
  });

  it('lets a named source through', () => {
    expect(hardIds('Menurut penelitian Harvard, retensi lebih penting.')).toEqual([]);
    expect(hardIds('Penelitian kami menunjukkan hal yang sebaliknya.')).toEqual([]);
    expect(hardIds('Our research shows the opposite, at least for B2B.')).toEqual([]);
    expect(hardIds('MIT research shows the opposite.')).toEqual([]);
  });
});

describe('soft tells', () => {
  it.each([
    ['This is a game-changer for indie devs.', 'en.vocab.game-changer'],
    ['We need to delve into the data.', 'en.verb.delve'],
    ['The AI landscape moves fast.', 'en.noun.landscape'],
    ['Moreover, the API is cheaper.', 'en.connective.moreover'],
    ["It's not just a tool, it's a mindset.", 'en.contrast.not-just'],
    ['Not only is it faster, but also cheaper.', 'en.contrast.not-only'],
    ['No meetings. No Slack. Just shipping.', 'any.structure.staccato'],
    ['It is fast, cheap, and reliable.', 'any.structure.three'],
    ['I code, I test, and I ship.', 'any.structure.three'],
    ['The team shipped it, highlighting the importance of speed.', 'en.structure.tack-on'],
    ['The result? Churn dropped by half.', 'en.structure.qa'],
    ['Wild!! Did you see that??', 'any.punct.doubled'],
    ['Ini krusial buat retensi.', 'id.vocab.krusial'],
    ['Kita harus memanfaatkan data yang ada.', 'id.verb.memanfaatkan'],
    ['Pendekatan ini merupakan langkah awal.', 'id.verb.merupakan'],
    ['Ini adalah sebuah langkah besar.', 'id.phrase.adalah-sebuah'],
    ['Di era digital ini, semua orang jualan online.', 'id.phrase.era'],
    ['Pelatihan ini tidak hanya meningkatkan skill, tetapi juga memperluas jaringan.', 'id.contrast.tidak-hanya'],
    ['Ini bukan sekadar tools, melainkan cara kerja.', 'id.contrast.bukan-sekadar'],
    ['Hal ini bikin onboarding lambat.', 'id.structure.hal-ini'],
    ['Dalam hal ini, tim produk yang salah.', 'id.phrase.dalam-hal-ini'],
    ['Secara keseluruhan, rilisnya oke.', 'id.phrase.keseluruhan'],
    ['Mari kita lihat datanya.', 'id.phrase.mari-kita'],
    ['Penting untuk dicatat, harga belum termasuk ongkir.', 'id.phrase.penting-dicatat'],
    ['Perlu diingat, ini masih beta.', 'id.phrase.perlu-diingat'],
    ['Ini sistem di mana setiap anggota bisa akses data.', 'id.structure.di-mana'],
    ['Selain itu, gue rasa harganya kemahalan.', 'id.connective.selain-itu'],
    ['Lo bisa coba fitur ini, Anda pasti suka kok.', 'id.register.anda'],
    ['Tim kami melakukan evaluasi setiap minggu.', 'id.structure.nominal'],
  ])('%s', (text, rule) => {
    const found = scanSlop(text).find((f) => f.ruleId === rule);
    expect(found?.severity).toBe('soft');
  });

  it('counts emoji and hashtags as soft by default', () => {
    const f = scanSlop(`Shipped it ${ROCKET} #buildinpublic`);
    expect(f.map((x) => [x.ruleId, x.severity])).toEqual([
      ['any.emoji', 'soft'],
      ['any.hashtag', 'soft'],
    ]);
  });

  it('keeps "di mana" for questions and places, and formal connectives in a formal reply', () => {
    expect(ruleIds('Lo tinggal di mana sekarang?')).toEqual([]);
    expect(ruleIds('Gue tau di mana masalahnya: cache-nya nggak pernah di-clear.')).toEqual([]);
    expect(ruleIds('Tempat di mana kita ketemu dulu udah tutup.')).toEqual([]);
    expect(ruleIds('Selain itu, harga juga perlu dipertimbangkan oleh Anda.')).toEqual([]);
  });
});

// Natural replies: no hard findings, and no rewrite even at the strict level.
const NATURAL = [
  'Setuju, tapi menurut gue masalahnya di onboarding, bukan di harga.',
  'We tried Tauri first. Less RAM, but WebView2 quirks cost us two weeks.',
  'Small thing: 100 user pertama kami datang dari balas thread orang, bukan dari launch.',
  'Bisa, asal thread-nya kebuka di app.',
  'What worked for us: read the thread first.',
  'Setuju banget. Tip kecil: baca full thread dulu.',
  'Terima kasih atas wawasannya, sangat relevan.',
  'Setuju, tapi onboarding-nya yang bikin churn.',
  'Iya sih, tapi kok harganya naik terus ya?',
  'Gue udah coba, ternyata nggak segampang itu deh.',
  'Wkwk sama, gue juga pernah kena.',
  'Kalo gue sih mending bikin waitlist dulu.',
  'Menurut gue sih masalahnya bukan di fiturnya, tapi di cara jualannya.',
  'Masalahnya bukan di harga, tapi di onboarding.',
  'Nggak cuma murah, tapi juga cepet.',
  'Wah, ini mirip banget sama yang gue alamin.',
  'Selamat ya! Semoga lancar launching-nya.',
  'Honestly gue juga ngerasa pricing-nya kemahalan.',
  'Literally baru kemarin gue ngomongin ini sama tim.',
  'Mohon maaf, apakah fitur ini sudah tersedia untuk akun bisnis?',
  'Kami sedang memeriksa laporan Anda dan akan segera memberi kabar.',
  'Harganya 10-15 ribu, tergantung ukuran.',
  'Same here. We moved to Postgres last year and never looked back.',
  'Fair point. We saw the same drop after removing the free tier.',
  'Absolutely not. The free tier is what got us the first 100 users.',
  "The problem isn't pricing, it's onboarding.",
  'Not sure I buy this. Our churn went down after we raised prices.',
  'Did you try caching the embeddings? Cut our latency in half.',
  'Congrats on the launch! The onboarding flow looks clean.',
  'Good question. I think it depends on how much support you can handle.',
  'A great question to ask is how you price the second seat.',
  'We use React, Vue and Svelte across teams.',
  'Took us 3 tries, 2 rewrites and 1 very long weekend.',
  "I'm an AI engineer and this matches what we see.",
  'Sebagai AI engineer, gue setuju.',
  `2020${EN_DASH}2025 was rough for us.`,
  `Check https://example.com/a${EM}b for details`,
  '@absolutely_dev the cache was the issue, not the CDN.',
  'Use --force only if you must.',
  "That's the thing with Electron, it just eats RAM.",
];

describe('false-positive guards', () => {
  it.each(NATURAL)('%s', (text) => {
    const f = scanSlop(text);
    expect(f.filter((x) => x.severity === 'hard')).toEqual([]);
    expect(needsRewrite(f, 'strict')).toBe(false);
    expect(autofix(text).text).toBe(text);
  });

  it('returns nothing for empty text', () => {
    expect(scanSlop('   ')).toEqual([]);
    expect(autofix('')).toEqual({ text: '', fixed: [] });
  });
});

describe('mixed language', () => {
  it('detects English, Indonesian and the mix', () => {
    expect(detectLang('We tried Tauri first. Less RAM, but WebView2 quirks cost us two weeks.')).toBe('en');
    expect(detectLang('Gue udah coba, ternyata nggak segampang itu deh.')).toBe('id');
    expect(detectLang('Bisa, asal thread-nya kebuka di app.')).toBe('id');
    expect(detectLang('Mantap! Semoga sukses selalu.')).toBe('id');
    expect(
      detectLang('This is exactly why we moved off Vercel, soalnya biaya bandwidth-nya gila banget kalau traffic naik.'),
    ).toBe('mixed');
    expect(detectLang('Honestly this is the best take, tapi menurut gue onboarding-nya yang bikin churn.')).toBe('mixed');
    expect(detectLang(`${ROCKET}${ROCKET}`)).toBe('en');
  });

  it('runs both rule sets on mixed text', () => {
    const ids = ruleIds('Honestly this is a game-changer, tapi di era digital ini semua orang bilang gitu.');
    expect(detectLang('Honestly this is a game-changer, tapi di era digital ini semua orang bilang gitu.')).toBe('mixed');
    expect(ids).toContain('en.vocab.game-changer');
    expect(ids).toContain('id.phrase.era');
  });

  it('keeps soft rules to the reply language and runs hard rules in any language', () => {
    const text = 'Great point! Ini crucial banget buat onboarding.';
    expect(ruleIds(text, { lang: 'id' })).toEqual(['en.chat.opener']);
    expect(ruleIds(text, { lang: 'mixed' })).toEqual(['en.chat.opener', 'en.vocab.crucial']);
  });

  it('never matches inside URLs or @mentions', () => {
    expect(ruleIds('@crucial_dev see https://example.com/leverage-the-landscape')).toEqual([]);
  });
});

describe('autofix', () => {
  it.each([
    [`We tried Tauri first ${EM} it saved RAM.`, 'We tried Tauri first. It saved RAM.'],
    [`We tried Tauri first${EM}it saved RAM but cost us two weeks.`, 'We tried Tauri first. It saved RAM but cost us two weeks.'],
    [`It works ${EM} mostly.`, 'It works, mostly.'],
    [`Onboarding${EM}not pricing${EM}is the problem.`, 'Onboarding, not pricing, is the problem.'],
    [`Onboarding ${EM} not pricing ${EM} is the problem.`, 'Onboarding, not pricing, is the problem.'],
    [`Yes ${EM} it does.`, 'Yes, it does.'],
    [`we tried tauri first ${EM} it saved ram`, 'we tried tauri first. it saved ram'],
    [`Harganya naik ${EM} itu masalahnya.`, 'Harganya naik. Itu masalahnya.'],
    [`Really? ${EM} no way.`, 'Really? No way.'],
    ['Shipping fast is good -- but shipping right is better.', 'Shipping fast is good, but shipping right is better.'],
    ['Wild!! Did you see the numbers??', 'Wild! Did you see the numbers?'],
    ['Great point! The real issue is onboarding, not pricing.', 'The real issue is onboarding, not pricing.'],
    ['@dan Great point! The real issue is onboarding, not pricing.', '@dan The real issue is onboarding, not pricing.'],
    ['Great point! \u{1F525} the real issue is onboarding, not pricing.', 'The real issue is onboarding, not pricing.'],
    ['Great question! Absolutely! The fix is a one-line config change.', 'The fix is a one-line config change.'],
    [`Great point! ${EM} the fix is simple and it works for teams.`, 'The fix is simple and it works for teams.'],
    ['Wah keren banget! Gue juga pernah nyoba ini di kantor.', 'Gue juga pernah nyoba ini di kantor.'],
    ['The fix was a one-line config change. Hope this helps!', 'The fix was a one-line config change.'],
    [
      'Udah gue coba, ternyata cache-nya yang bikin lambat. Semoga bermanfaat!',
      'Udah gue coba, ternyata cache-nya yang bikin lambat.',
    ],
  ])('%s', (input, output) => {
    expect(autofix(input).text).toBe(output);
  });

  it('keeps an opener when the rest would be too short to stand alone', () => {
    expect(autofix('Great point!').text).toBe('Great point!');
    expect(autofix('Love this! Fixed it. Hope this helps!').text).toBe('Love this! Fixed it.');
  });

  it('leaves openers that run into the sentence for the rewrite pass', () => {
    const r = autofix('Absolutely, the onboarding is the problem.');
    expect(r.text).toBe('Absolutely, the onboarding is the problem.');
    expect(r.fixed).toEqual([]);
  });

  it('drops trailing hashtags and emoji only when Never say asks for it', () => {
    const text = `Shipped it on Friday. ${ROCKET} #buildinpublic`;
    expect(autofix(text).text).toBe(text);
    expect(autofix(text, { neverSay: ['emoji', 'hashtags'] }).text).toBe('Shipped it on Friday.');
    expect(autofix(text, { neverSay: ['hashtags'] }).text).toBe(`Shipped it on Friday. ${ROCKET}`);
    expect(autofix('Shipped it #buildinpublic #indiehackers', { neverSay: ['Hashtags'] }).text).toBe('Shipped it');
    // A lone tag right after a word may be part of the sentence.
    expect(autofix('This is why I love #buildinpublic', { neverSay: ['hashtags'] }).text).toBe(
      'This is why I love #buildinpublic',
    );
  });

  it('turns banned range dashes into hyphens and leaves ranges alone otherwise', () => {
    expect(autofix(`2020${EN_DASH}2025 was rough for us.`).text).toBe(`2020${EN_DASH}2025 was rough for us.`);
    expect(autofix(`2020${EN_DASH}2025 was rough for us.`, { neverSay: ['em dash'] }).text).toBe('2020-2025 was rough for us.');
  });

  it('reports what it fixed, positioned in the original text', () => {
    const text = `Great point!! The fix ${EM} a one-line config change ${EM} shipped today.`;
    const r = autofix(text);
    expect(r.text).toBe('The fix, a one-line config change, shipped today.');
    expect(r.fixed.map((f) => f.ruleId)).toEqual(['en.chat.opener', 'any.punct.doubled', 'any.punct.dash', 'any.punct.dash']);
    for (const f of r.fixed) expect(text.slice(f.start, f.end)).toBe(f.match);
    expect(scanSlop(r.text)).toEqual([]);
  });

  it('never changes the words', () => {
    const text = `Small thing ${EM} we moved to Postgres!! It cut costs.`;
    const strip = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu);
    expect(strip(autofix(text).text)).toEqual(strip(text));
  });
});

describe('needsRewrite', () => {
  it('uses the thresholds', () => {
    expect(SOFT_THRESHOLD).toEqual({ strict: 2, light: 3 });
  });

  it('rewrites at strict on any hard finding or 2 distinct soft rules', () => {
    expect(needsRewrite([])).toBe(false);
    expect(needsRewrite([finding('a')], 'strict')).toBe(false);
    expect(needsRewrite([finding('a'), finding('a'), finding('a')], 'strict')).toBe(false);
    expect(needsRewrite([finding('a'), finding('b')], 'strict')).toBe(true);
    expect(needsRewrite([finding('a', 'hard')], 'strict')).toBe(true);
  });

  it('rewrites at light on any hard finding or 3 distinct soft rules', () => {
    expect(needsRewrite([finding('a'), finding('b')], 'light')).toBe(false);
    expect(needsRewrite([finding('a'), finding('b'), finding('c')], 'light')).toBe(true);
    expect(needsRewrite([finding('a', 'hard')], 'light')).toBe(true);
  });

  it('works on real drafts', () => {
    const two = scanSlop('Ini adalah sebuah sistem di mana setiap anggota bisa akses data.');
    expect(needsRewrite(two, 'strict')).toBe(true);
    expect(needsRewrite(two, 'light')).toBe(false);
    const three = scanSlop('Di era digital ini, kita harus memanfaatkan ekosistem yang ada.');
    expect(needsRewrite(three, 'light')).toBe(true);
  });

  it('skips the noisiest soft rules at the light level', () => {
    expect(ruleIds('It is fast, cheap, and reliable.', { level: 'light' })).toEqual([]);
    expect(ruleIds('The result? Churn dropped by half.', { level: 'light' })).toEqual([]);
    expect(ruleIds('Hal ini bikin onboarding lambat.', { level: 'light' })).toEqual([]);
  });
});

describe('Never say', () => {
  it('"emoji" makes emoji hard', () => {
    const f = scanSlop(`Shipped ${ROCKET}`, { neverSay: ['emoji'] });
    expect(f).toMatchObject([{ ruleId: 'any.emoji', severity: 'hard', hint: expect.stringContaining('never uses emoji') }]);
  });

  it('"hashtags" makes hashtags hard, whatever the case or form', () => {
    for (const entry of ['hashtags', 'Hashtags', '#hashtag']) {
      expect(scanSlop('Shipped #buildinpublic', { neverSay: [entry] })).toMatchObject([{ ruleId: 'any.hashtag', severity: 'hard' }]);
    }
  });

  it('"em dash" also catches ranges and spaced hyphens', () => {
    expect(ruleIds(`2020${EN_DASH}2025 was rough.`)).toEqual([]);
    expect(ruleIds('Fast - and cheap.')).toEqual([]);
    for (const entry of ['em dash', 'EM DASH', 'em-dash', 'dashes', EM]) {
      expect(hardIds(`2020${EN_DASH}2025 was rough.`, { neverSay: [entry] })).toEqual(['any.punct.dash']);
      expect(hardIds('Fast - and cheap.', { neverSay: [entry] })).toEqual(['any.punct.dash']);
    }
  });

  it('turns other entries into hard literal phrases, loose on case, apostrophes, hyphens and edge punctuation', () => {
    const neverSay = ['Great point!', 'game changer', "Let's dive in", 'gue', 'lo'];
    expect(hardIds('Great point. The cache was it.', { neverSay })).toContain('voice.never.great-point');
    expect(hardIds('This is a game-changer.', { neverSay })).toContain('voice.never.game-changer');
    expect(hardIds('Let\u{2019}s dive in.', { neverSay })).toContain('voice.never.let-s-dive-in');
    expect(hardIds('Gue setuju.', { neverSay })).toContain('voice.never.gue');
    expect(hardIds('Lo bisa coba.', { neverSay })).toContain('voice.never.lo');
    expect(hardIds('lol same, kalo lokal beda.', { neverSay })).toEqual([]);
    const f = scanSlop('This is a game-changer.', { neverSay }).find((x) => x.ruleId === 'voice.never.game-changer');
    expect(f).toMatchObject({ label: '"game changer"', hint: expect.stringContaining('never says "game changer"') });
  });

  it('replaces a soft rule on the same words, and sits beside a hard one', () => {
    expect(ruleIds('This is crucial.', { neverSay: ['crucial'] })).toEqual(['voice.never.crucial']);
    expect(hardIds('Great point. The cache was it.', { neverSay: ['Great point!'] })).toEqual([
      'en.chat.opener',
      'voice.never.great-point',
    ]);
  });

  it('ignores blank entries', () => {
    expect(scanSlop('We shipped it.', { neverSay: ['', '   '] })).toEqual([]);
  });
});

describe('promptRules', () => {
  const langs = ['en', 'id', 'mixed'] as const;
  const levels = ['strict', 'light'] as const;

  it('stays compact', () => {
    for (const lang of langs) for (const level of levels) expect(promptRules(lang, level).length).toBeLessThan(1800);
  });

  it('carries the shared rules and no dashes of its own', () => {
    for (const lang of langs) {
      for (const level of levels) {
        const rules = promptRules(lang, level);
        expect(rules).toContain('No em dashes or en dashes');
        expect(rules).toContain("Don't invent facts, numbers, links or personal experiences");
        expect(rules).toContain('No hashtags or emoji unless the voice uses them');
        expect(rules).not.toMatch(/[\u{2013}\u{2014}]/u);
      }
    }
  });

  it('covers each language', () => {
    expect(promptRules('en')).toContain('No em dashes or en dashes');
    expect(promptRules('en')).toContain('not just X');
    expect(promptRules('en')).toContain('contractions');
    expect(promptRules('id')).toContain('No "Anda" in a casual reply');
    expect(promptRules('id')).toContain('nominalisations');
    expect(promptRules('id')).toContain('di mana');
    const mixed = promptRules('mixed');
    expect(mixed).toContain('Great point!');
    expect(mixed).toContain('Semoga bermanfaat');
    expect(mixed).toContain('Code-switch');
  });
});

describe('rewriteBrief', () => {
  it('lists each tell with its hint and what must stay', () => {
    const brief = rewriteBrief(scanSlop(`Great point! This is a game-changer ${EM} seamless ${EM} and crucial.`));
    expect(brief).toContain('- chat opener ("Great point!"): Cut the praise or agreement opener');
    expect(brief).toContain(`- em dash ("${EM}", 2 times): Replace the dash`);
    expect(brief).toContain('- "game-changer": ');
    expect(brief).toContain('Revise only these spots');
    expect(brief).toContain('the meaning, the voice, the language mix and about the same length');
    // Hard tells come first.
    expect(brief.indexOf('chat opener')).toBeLessThan(brief.indexOf('"game-changer"'));
  });

  it('is empty when there is nothing to fix', () => {
    expect(rewriteBrief([])).toBe('');
  });
});

describe('toMarks', () => {
  it('keeps one mark per rule and label', () => {
    const marks = toMarks(scanSlop(`One ${EM} two ${EM} three ${EN_DASH} four.`));
    expect(marks).toEqual([
      { ruleId: 'any.punct.dash', label: 'em dash' },
      { ruleId: 'any.punct.dash', label: 'en dash' },
    ]);
  });
});

describe('source files', () => {
  it('hold no raw invisible or private-use characters', () => {
    const dir = fileURLToPath(new URL('.', import.meta.url));
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
      const source = readFileSync(`${dir}/${name}`, 'utf8');
      expect(source, name).not.toMatch(/[\p{Cf}\p{Co}\p{Zl}\p{Zp}]/u);
    }
  });
});
