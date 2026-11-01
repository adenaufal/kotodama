// Writes the synthetic X GraphQL fixtures parse.test.ts reads, into this folder.
// Shapes follow X's 2025-2026 web client responses (user objects checked
// against live x.com responses on 2026-10-31); every person, id and text is
// made up (the people are the prototype's sample cast). Never paste real
// responses here. Output is pure ASCII: anything else becomes a \u escape.
// Usage, from desktop/: node src/main/x/__fixtures__/generate.mjs

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = process.argv[2] ?? dirname(fileURLToPath(import.meta.url));

const EPOCH = 1288834974657n;
/** Sat Oct 31 2026 09:00:00 UTC: "now" for every fixture. */
const BASE = Date.UTC(2026, 9, 31, 9, 0, 0);

const snow = (minutes, seq = 0) => (((BigInt(BASE - minutes * 60_000) - EPOCH) << 22n) | BigInt(seq)).toString();
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');
function xdate(minutes) {
  const d = new Date(BASE - minutes * 60_000);
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} +0000 ${d.getUTCFullYear()}`;
}
const cp = (s) => [...s].length;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const b64 = (s) => Buffer.from(s).toString('base64');

// ------------------------------------------------------------------ users

/** The 2026 shape: no legacy block; counts in relationship_counts and tweet_counts. */
function userNew({ id, handle, name, avatar, followers, following, followedBy, blue = false, location = 'Jakarta' }) {
  return {
    __typename: 'User',
    action_counts: { favorites_count: 1204 },
    affiliates_highlighted_label: {},
    avatar: { image_url: avatar },
    banner: { image_url: `https://pbs.twimg.com/profile_banners/${id}/1761900000` },
    core: { created_at: 'Tue Mar 12 03:14:15 +0000 2019', name, screen_name: handle },
    follow_request_sent: false,
    has_graduated_access: true,
    id: b64(`User:${id}`),
    is_blue_verified: blue,
    location: { location },
    media_permissions: { can_media_tag: true },
    notifications_settings: { notifications_enabled: false },
    parody_commentary_fan_label: 'None',
    pinned_items: { tweet_ids_str: [] },
    possibly_sensitive: false,
    privacy: { protected: false },
    profile_bio: { description: '', entities: { description: { urls: [] } } },
    profile_description_language: 'en',
    profile_image_shape: 'Circle',
    profile_metadata: { profile_interstitial_type: '' },
    profile_translation: { translator_type: 'none' },
    relationship_counts: { followers, following: 410 },
    relationship_perspectives: { blocked_by: false, blocking: false, followed_by: followedBy, following, live_following: false, muting: false },
    rest_id: id,
    super_follow_eligible: false,
    super_followed_by: false,
    super_following: false,
    tweet_counts: { media_tweets: 83, tweets: 3418 },
    verification: { verified: false },
    website: { url: '' },
  };
}

/** The older shape: everything under legacy (still seen in some responses). */
function userOld({ id, handle, name, avatar, followers, following, followedBy }) {
  return {
    __typename: 'User',
    id: b64(`User:${id}`),
    rest_id: id,
    affiliates_highlighted_label: {},
    has_graduated_access: true,
    is_blue_verified: false,
    profile_image_shape: 'Circle',
    legacy: {
      can_dm: false,
      can_media_tag: true,
      created_at: 'Sun Jun 02 11:20:00 +0000 2013',
      default_profile: true,
      default_profile_image: false,
      description: '',
      entities: { description: { urls: [] } },
      fast_followers_count: 0,
      favourites_count: 902,
      followed_by: followedBy,
      following,
      followers_count: followers,
      friends_count: 300,
      has_custom_timelines: false,
      is_translator: false,
      listed_count: 4,
      location: 'Bandung',
      media_count: 20,
      name,
      normal_followers_count: followers,
      pinned_tweet_ids_str: [],
      possibly_sensitive: false,
      profile_image_url_https: avatar,
      profile_interstitial_type: '',
      screen_name: handle,
      statuses_count: 2104,
      translator_type: 'none',
      verified: false,
      want_retweets: false,
      withheld_in_countries: [],
    },
  };
}

const avatar = (id, slug) => `https://pbs.twimg.com/profile_images/${id}/${slug}_normal.jpg`;
const RARA = userNew({ id: '1500000000000000001', handle: 'rarabuilds', name: 'Rara Prameswari', avatar: avatar('1500000000000000001', 'rara'), followers: 8400, following: true, followedBy: true });
const DIMAS = userOld({ id: '1500000000000000002', handle: 'dimasarya_', name: 'Dimas Arya', avatar: avatar('1500000000000000002', 'dimas'), followers: 3100, following: true, followedBy: true });
const NADIA = userNew({ id: '1500000000000000003', handle: 'nadiaputri', name: 'Nadia Putri', avatar: avatar('1500000000000000003', 'nadia'), followers: 52000, following: true, followedBy: false, blue: true });
const FAJAR = userNew({ id: '1500000000000000004', handle: 'fajarnug', name: 'Fajar Nugraha', avatar: avatar('1500000000000000004', 'fajar'), followers: 2700, following: false, followedBy: false });
const LUKMAN = userNew({ id: '1500000000000000005', handle: 'lukmanhkm', name: 'Lukman Hakim', avatar: avatar('1500000000000000005', 'lukman'), followers: 1200, following: false, followedBy: true });
const BIMA = userNew({ id: '1500000000000000006', handle: 'bimawks', name: 'Bima Wicaksana', avatar: avatar('1500000000000000006', 'bima'), followers: 4100, following: true, followedBy: false });
// A display name carrying a right-to-left override, a bell, a zero-width space and two Unicode tag characters.
const SEKAR = userNew({ id: '1500000000000000007', handle: 'sekarayu', name: 'Sekar Ayu\u202E\u0007\u200B\u{E0041}\u{E0042}', avatar: avatar('1500000000000000007', 'sekar'), followers: 9800, following: true, followedBy: false });
// An avatar off X's image hosts: the parser must drop it.
const ZHAFIR = userNew({ id: '1500000000000000008', handle: 'zhafir_dev', name: 'Zhafir', avatar: 'https://images.example.net/zhafir.png', followers: 640, following: false, followedBy: true });
const AYU = userNew({ id: '1500000000000000009', handle: 'ayulestari', name: 'Ayu Lestari', avatar: avatar('1500000000000000009', 'ayu'), followers: 15000, following: true, followedBy: false });
const KIRANA = userNew({ id: '1500000000000000010', handle: 'kiranaux', name: 'Kirana Dewi', avatar: avatar('1500000000000000010', 'kirana'), followers: 2200, following: false, followedBy: false });
const ADE = userNew({ id: '1690000000000000001', handle: 'adenaufal', name: 'Ade', avatar: avatar('1690000000000000001', 'ade'), followers: 2300, following: false, followedBy: false });
const ACME = userNew({ id: '1600000000000000099', handle: 'acme_ads', name: 'Acme Replies', avatar: avatar('1600000000000000099', 'acme'), followers: 120000, following: false, followedBy: false, blue: true });

// ------------------------------------------------------------------ tweets

function tweet({ id, user, minutes, text, lang = 'en', lead = '', trail = '', urls = [], mentions = [], media, replyTo, conversation, metrics, views, extra = {}, legacyExtra = {} }) {
  // `text` is what X shows; `lead` the hidden reply mentions before it, `trail` the
  // hidden media link after it. full_text is HTML-escaped; display_text_range
  // counts code points of the unescaped text.
  const full = lead + text + trail;
  const legacy = {
    bookmark_count: metrics.bookmarks ?? 0,
    bookmarked: false,
    created_at: xdate(minutes),
    conversation_id_str: conversation ?? id,
    display_text_range: [cp(lead), cp(lead + text)],
    entities: { hashtags: [], symbols: [], timestamps: [], urls, user_mentions: mentions, ...(media ? { media } : {}) },
    ...(media ? { extended_entities: { media } } : {}),
    favorite_count: metrics.likes,
    favorited: false,
    full_text: esc(full),
    ...(replyTo ? { in_reply_to_screen_name: replyTo.user.core?.screen_name ?? replyTo.user.legacy.screen_name, in_reply_to_status_id_str: replyTo.id, in_reply_to_user_id_str: replyTo.user.rest_id } : {}),
    is_quote_status: false,
    lang,
    quote_count: metrics.quotes ?? 0,
    reply_count: metrics.replies,
    retweet_count: metrics.reposts,
    retweeted: false,
    user_id_str: user.rest_id,
    id_str: id,
    ...legacyExtra,
  };
  return {
    __typename: 'Tweet',
    rest_id: id,
    cashtag_attachments: [],
    core: { user_results: { result: user } },
    content_disclosure: { ai_generated_disclosure: { ai_generated_detection_source: 'None', can_edit: false, has_ai_generated_media: false } },
    unmention_data: {},
    edit_control: { edit_tweet_ids: [id], editable_until_msecs: String(BASE - minutes * 60_000 + 3_600_000), is_edit_eligible: true, edits_remaining: '5' },
    is_translatable: lang !== 'en',
    views: views !== undefined ? { count: String(views), state: 'EnabledWithCount' } : { state: 'Enabled' },
    source: '<a href="https://mobile.twitter.com" rel="nofollow">Twitter Web App</a>',
    grok_analysis_button: true,
    legacy,
    ...extra,
  };
}

function mention(user, at) {
  const handle = user.core?.screen_name ?? user.legacy.screen_name;
  return { id_str: user.rest_id, name: user.core?.name ?? user.legacy.name, screen_name: handle, indices: [at, at + 1 + handle.length] };
}

function photo({ tco, owner, id, file, alt, width = 1200, height = 675, at }) {
  return {
    display_url: `pic.x.com/${tco.split('/').pop()}`,
    expanded_url: `https://x.com/${owner}/status/${id}/photo/1`,
    id_str: snow(0, 7),
    indices: [at, at + tco.length],
    media_key: `3_${id}`,
    media_url_https: file,
    type: 'photo',
    url: tco,
    ext_alt_text: alt,
    ext_media_availability: { status: 'Available' },
    features: { large: { faces: [] }, medium: { faces: [] }, small: { faces: [] }, orig: { faces: [] } },
    sizes: { large: { h: height, w: width, resize: 'fit' }, medium: { h: height, w: width, resize: 'fit' }, small: { h: 383, w: 680, resize: 'fit' }, thumb: { h: 150, w: 150, resize: 'crop' } },
    original_info: { height, width, focus_rects: [] },
    allow_download_status: { allow_download: true },
    media_results: { result: { media_key: `3_${id}` } },
  };
}

const CLIENT_EVENT = { component: 'for_you_home', element: 'tweet', details: { timelinesDetails: { injectionType: 'RankedOrganicTweet', controllerData: 'DAACDAABDAABCgABAAAAAAAAAAAKAAkAAAAAAAAAAAAAAA==' } } };

function itemEntry(entryId, result, more = {}) {
  return {
    entryId,
    sortIndex: entryId.replace(/\D/g, '').slice(-19) || '1',
    content: {
      entryType: 'TimelineTimelineItem',
      __typename: 'TimelineTimelineItem',
      itemContent: { itemType: 'TimelineTweet', __typename: 'TimelineTweet', tweet_results: { result }, tweetDisplayType: 'Tweet', ...more },
      clientEventInfo: CLIENT_EVENT,
    },
  };
}

function moduleEntry(entryId, items, displayType, more = {}) {
  return {
    entryId,
    sortIndex: entryId.replace(/\D/g, '').slice(-19) || '1',
    content: {
      entryType: 'TimelineTimelineModule',
      __typename: 'TimelineTimelineModule',
      items: items.map(([id, itemContent]) => ({ entryId: id, item: { itemContent, clientEventInfo: CLIENT_EVENT } })),
      displayType,
      clientEventInfo: CLIENT_EVENT,
      ...more,
    },
  };
}

const tweetItem = (result) => ({ itemType: 'TimelineTweet', __typename: 'TimelineTweet', tweet_results: { result }, tweetDisplayType: 'Tweet' });
const cursor = (entryId, cursorType) => ({
  entryId,
  sortIndex: entryId.replace(/\D/g, '').slice(-19) || '1',
  content: { entryType: 'TimelineTimelineCursor', __typename: 'TimelineTimelineCursor', value: b64(`${cursorType}:${entryId}`), cursorType },
});

// ------------------------------------------------------------------ HomeTimeline

function homeTimeline() {
  // A: photo with alt text; &amp; and &lt; in the text; the media link hidden by display_text_range.
  const A = snow(12, 1);
  const aText = 'AI reply tools keep failing for one boring reason: they read the post, not the conversation. Q&A threads get it worst <3';
  const aLink = 'https://t.co/Rp0hOto1Ab';
  const a = tweet({
    id: A, user: RARA, minutes: 12, text: aText, trail: ` ${aLink}`,
    media: [photo({ tco: aLink, owner: 'rarabuilds', id: A, file: 'https://pbs.twimg.com/media/GzRaRa01AAAbcde.jpg', alt: 'Screenshot: a seven-post thread answered with "Great point, totally agree" four seconds later', at: cp(aText) + 1 })],
    metrics: { replies: 18, reposts: 42, likes: 310, quotes: 7, bookmarks: 25 }, views: 12034,
  });

  // B: a post behind TweetWithVisibilityResults, author in the older user shape.
  const B = snow(25, 1);
  const bInner = tweet({ id: B, user: DIMAS, minutes: 25, lang: 'in', text: 'Lagi bandingin Electron vs Tauri buat app internal. Di Windows RAM-nya ternyata beda tipis.', metrics: { replies: 6, reposts: 2, likes: 48 }, views: 3300 });
  delete bInner.__typename;
  const b = {
    __typename: 'TweetWithVisibilityResults',
    tweet: bInner,
    limitedActionResults: { limited_actions: [{ action: 'Reply', prompt: { __typename: 'CtaLimitedActionPrompt', cta_type: 'SeeConversation', headline: { text: 'Who can reply?', entities: [] }, subtext: { text: 'People the author mentioned can reply', entities: [] } } }] },
  };

  // P: an ad. Left out, author and all.
  const P = snow(20, 9);
  const p = tweet({ id: P, user: ACME, minutes: 20, text: 'Supercharge every reply with AcmeBot. Try it free.', metrics: { replies: 2, reposts: 1, likes: 9 }, views: 88000 });

  // C: Bima reposts Nadia: the Post is Nadia's, repostedBy Bima.
  const N0 = snow(64, 1);
  const nText = "Reply guys aren't the problem. Low-effort replies are. Say one specific thing, or keep scrolling.";
  const nadia = tweet({ id: N0, user: NADIA, minutes: 64, text: nText, metrics: { replies: 140, reposts: 96, likes: 1900, quotes: 31, bookmarks: 220 }, views: 214000 });
  const C = snow(30, 1);
  const c = tweet({
    id: C, user: BIMA, minutes: 30, text: `RT @nadiaputri: ${nText}`, mentions: [mention(NADIA, 3)],
    metrics: { replies: 0, reposts: 96, likes: 0 },
    legacyExtra: { retweeted_status_result: { result: nadia } },
  });

  // D: Ayu quotes Fajar. The quote's permalink comes off the end of the text.
  const F0 = snow(125, 1);
  const fajar = tweet({ id: F0, user: FAJAR, minutes: 125, lang: 'in', text: '1/ Kenapa produk lokal susah dapet 100 user pertama? Thread pendek, dari tiga kali gagal launch.', metrics: { replies: 3, reposts: 11, likes: 86, quotes: 2 }, views: 7400 });
  const D = snow(41, 1);
  const dText = 'This is the part nobody budgets for.';
  const dLink = 'https://t.co/QuOtE00001';
  const quoteUrl = `https://twitter.com/fajarnug/status/${F0}`;
  const d = tweet({
    id: D, user: AYU, minutes: 41, text: `${dText} ${dLink}`,
    urls: [{ display_url: 'x.com/fajarnug/statu…', expanded_url: quoteUrl, url: dLink, indices: [cp(dText) + 1, cp(dText) + 1 + dLink.length] }],
    metrics: { replies: 12, reposts: 20, likes: 260, quotes: 4 }, views: 18000,
    legacyExtra: { is_quote_status: true, quoted_status_id_str: F0, quoted_status_permalink: { url: dLink, expanded: quoteUrl, display: 'x.com/fajarnug/statu…' } },
    extra: { quoted_status_result: { result: fajar } },
  });

  // E: a long post. legacy.full_text is cut short; note_tweet has all of it.
  const E = snow(131, 1);
  const longLink = 'https://t.co/LoNgLiNk01';
  const noteText = [
    'Anyone using local AI tools for drafting? Latency still kills it for me past 8B.',
    '',
    'What I tried this month:',
    '- 3B on CPU: fast, but every reply sounds the same.',
    '- 8B on the laptop GPU: good drafts, 9 seconds each.',
    '- 14B: better again, and too slow to use while the thread is still fresh.',
    '',
    `Notes and numbers: ${longLink}`,
    '',
    'If you got 8B under 3 seconds on a normal laptop, tell me how. Serius, aku penasaran.',
  ].join('\n');
  const cut = noteText.slice(0, noteText.lastIndexOf(' ', 270));
  const e = tweet({
    id: E, user: SEKAR, minutes: 131, text: cut, metrics: { replies: 7, reposts: 1, likes: 29 }, views: 2900,
    extra: {
      note_tweet: {
        is_expandable: true,
        note_tweet_results: {
          result: {
            id: b64(`NoteTweet:${E}`),
            text: noteText,
            entity_set: {
              hashtags: [],
              symbols: [],
              timestamps: [],
              urls: [{ display_url: 'sekar.dev/local-llm-notes', expanded_url: 'https://sekar.dev/local-llm-notes', url: longLink, indices: [cp(noteText.slice(0, noteText.indexOf(longLink))), cp(noteText.slice(0, noteText.indexOf(longLink))) + longLink.length] }],
              user_mentions: [],
            },
            richtext: { richtext_tags: [] },
            media: { inline_media: [] },
          },
        },
      },
    },
  });

  // F: video and GIF posters (and a plain-http image, which must go).
  const F = snow(35, 1);
  const fText = 'Demo of the margin notes, recorded on Windows 11.';
  const fLink = 'https://t.co/ViDeO00001';
  const at = cp(fText) + 1;
  const f = tweet({
    id: F, user: ZHAFIR, minutes: 35, text: fText, trail: ` ${fLink}`,
    media: [
      {
        ...photo({ tco: fLink, owner: 'zhafir_dev', id: F, file: `https://pbs.twimg.com/amplify_video_thumb/${F}/img/vZh4f1rDemo.jpg`, alt: 'Screen recording: the reading margin filling in while a thread loads', width: 1280, height: 720, at }),
        type: 'video',
        media_key: `13_${F}`,
        video_info: { aspect_ratio: [16, 9], duration_millis: 14000, variants: [{ content_type: 'application/x-mpegURL', url: `https://video.twimg.com/amplify_video/${F}/pl/demo.m3u8` }, { bitrate: 2176000, content_type: 'video/mp4', url: `https://video.twimg.com/amplify_video/${F}/vid/avc1/1280x720/demo.mp4` }] },
      },
      { ...photo({ tco: fLink, owner: 'zhafir_dev', id: F, file: 'https://pbs.twimg.com/tweet_video_thumb/GzGif0001.jpg', alt: null, width: 480, height: 270, at }), type: 'animated_gif', media_key: `16_${F}`, ext_alt_text: null },
      { ...photo({ tco: fLink, owner: 'zhafir_dev', id: F, file: 'http://pbs.twimg.com/media/PlainHttp01.jpg', alt: 'served over plain http', at }), media_key: `3_${F}9` },
    ],
    metrics: { replies: 3, reposts: 2, likes: 19 }, views: 1100,
  });

  // G: a link card. The link stays in the text, expanded.
  const G = snow(47, 1);
  const gLink = 'https://t.co/CaRd000001';
  const gText = `Notes on reading threads before replying: ${gLink}`;
  const g = tweet({
    id: G, user: LUKMAN, minutes: 47, text: gText,
    urls: [{ display_url: 'lukman.id/notes/reading-…', expanded_url: 'https://lukman.id/notes/reading-threads', url: gLink, indices: [cp(gText) - gLink.length, cp(gText)] }],
    metrics: { replies: 2, reposts: 4, likes: 33 }, views: 1500,
    extra: {
      card: {
        rest_id: gLink,
        legacy: {
          binding_values: [
            { key: 'description', value: { string_value: 'Why the last post is the least useful part of a thread.', type: 'STRING' } },
            { key: 'domain', value: { string_value: 'lukman.id', type: 'STRING' } },
            { key: 'thumbnail_image', value: { image_value: { height: 144, width: 144, url: 'https://pbs.twimg.com/card_img/1986000000000000001/AbCdEf?format=jpg&name=144x144_2' }, type: 'IMAGE' } },
            { key: 'title', value: { string_value: 'Reading threads before replying', type: 'STRING' } },
            { key: 'vanity_url', value: { scribe_key: 'vanity_url', string_value: 'lukman.id', type: 'STRING' } },
            { key: 'card_url', value: { scribe_key: 'card_url', string_value: gLink, type: 'STRING' } },
          ],
          card_platform: { platform: { audience: { name: 'production' }, device: { name: 'Swift', version: '12' } } },
          name: 'summary_large_image',
          url: gLink,
          user_refs_results: [],
        },
      },
    },
  });

  // AR: an X Article. The post's own text is only the article's link; the article becomes the card.
  const AR = snow(75, 1);
  const articleId = snow(76, 4);
  const arLink = 'https://t.co/ArTiClE001';
  const ar = tweet({
    id: AR, user: FAJAR, minutes: 75, lang: 'zxx', text: arLink,
    urls: [{ display_url: `x.com/i/article/${articleId}`, expanded_url: `http://x.com/i/article/${articleId}`, url: arLink, indices: [0, arLink.length] }],
    metrics: { replies: 5, reposts: 14, likes: 120, bookmarks: 31 }, views: 9100,
    extra: {
      article: {
        article_results: {
          result: {
            cover_media: {
              id: b64(`ApiMedia:${snow(76, 5)}`),
              media_id: snow(76, 5),
              media_info: { __typename: 'ApiImage', original_img_height: 900, original_img_url: 'https://pbs.twimg.com/media/GzArticleCover01.jpg', original_img_width: 1600 },
              media_key: `3_${snow(76, 5)}`,
            },
            id: b64(`ArticleEntity:${articleId}`),
            lifecycle_state: { modified_at_secs: Math.floor((BASE - 76 * 60_000) / 1000) },
            metadata: { first_published_at_secs: Math.floor((BASE - 76 * 60_000) / 1000) },
            preview_text: 'Tiga kali gagal launch, satu pelajaran: 100 user pertama datang dari percakapan, bukan dari pengumuman.',
            rest_id: articleId,
            title: '100 user pertama: yang benar-benar berhasil',
          },
        },
      },
    },
  });

  // H: a conversation module: Rara's post and Bima's reply (its leading @rarabuilds hidden).
  const H1 = snow(52, 1);
  const h1 = tweet({ id: H1, user: RARA, minutes: 52, text: 'Spent the weekend running six AI reply tools on my own timeline. Same posts, six sets of drafts, one pattern.', metrics: { replies: 9, reposts: 6, likes: 140, quotes: 1 }, views: 6100 });
  const H2 = snow(31, 1);
  const hLead = '@rarabuilds ';
  const hText = 'Curious which one handled threads. @nadiaputri said the same thing last week.';
  const h2 = tweet({
    id: H2, user: BIMA, minutes: 31, lead: hLead, text: hText, replyTo: { id: H1, user: RARA }, conversation: H1,
    mentions: [mention(RARA, 0), mention(NADIA, cp(hLead) + hText.indexOf('@nadiaputri'))],
    metrics: { replies: 1, reposts: 0, likes: 12 }, views: 900,
  });

  // T: a post that is gone.
  const T = snow(55, 1);
  const tomb = { __typename: 'TweetTombstone', tombstone: { __typename: 'TextTombstone', text: { rtl: false, text: 'This Post is from a suspended account. Learn more', entities: [] } } };

  return {
    data: {
      home: {
        home_timeline_urt: {
          instructions: [
            {
              type: 'TimelineAddEntries',
              entries: [
                itemEntry(`tweet-${A}`, a),
                itemEntry(`tweet-${B}`, b),
                itemEntry(`promoted-tweet-${P}-8f2c1a3b9d0e`, p, {
                  promotedMetadata: {
                    advertiser_results: { result: ACME },
                    disclosureType: 'NoDisclosure',
                    experimentValues: [],
                    impressionId: '2a1b3c4d5e6f7081',
                    impressionString: '2a1b3c4d5e6f7081',
                    clickTrackingInfo: { urlParams: [] },
                  },
                }),
                itemEntry(`tweet-${C}`, c),
                itemEntry(`tweet-${D}`, d),
                itemEntry(`tweet-${E}`, e),
                itemEntry(`tweet-${F}`, f),
                itemEntry(`tweet-${G}`, g),
                itemEntry(`tweet-${AR}`, ar),
                moduleEntry(`home-conversation-${H2}`, [[`home-conversation-${H2}-tweet-${H1}`, tweetItem(h1)], [`home-conversation-${H2}-tweet-${H2}`, tweetItem(h2)]], 'VerticalConversation', { metadata: { conversationMetadata: { allTweetIds: [H1, H2], enableDeduplication: true } } }),
                moduleEntry(`who-to-follow-${snow(1, 2)}`, [
                  [`who-to-follow-${snow(1, 2)}-user-${KIRANA.rest_id}`, { itemType: 'TimelineUser', __typename: 'TimelineUser', user_results: { result: KIRANA }, userDisplayType: 'User' }],
                  [`who-to-follow-${snow(1, 2)}-user-${FAJAR.rest_id}`, { itemType: 'TimelineUser', __typename: 'TimelineUser', user_results: { result: FAJAR }, userDisplayType: 'User' }],
                ], 'Vertical', { header: { displayType: 'Classic', text: 'Who to follow', sticky: false }, footer: { displayType: 'Classic', text: 'Show more' } }),
                itemEntry(`tweet-${T}`, tomb),
                cursor(`cursor-top-${snow(0, 3)}`, 'Top'),
                cursor(`cursor-bottom-${snow(0, 4)}`, 'Bottom'),
              ],
            },
          ],
          responseObjects: { feedbackActions: [] },
          metadata: { scribeConfig: { page: 'for_you' } },
        },
      },
    },
  };
}

// ------------------------------------------------------------------ TweetDetail

const R0 = snow(52, 5);
const B1 = snow(31, 5);
const FOCAL = snow(12, 5);
const S1 = snow(11, 5);
const S2 = snow(10, 5);
const N1 = snow(9, 5);
const R2 = snow(8, 5);

function tweetDetail() {
  const r0 = tweet({ id: R0, user: RARA, minutes: 52, text: 'Spent the weekend running six AI reply tools on my own timeline. Same posts, six sets of drafts, one pattern. Notes below.', metrics: { replies: 9, reposts: 6, likes: 140, quotes: 1 }, views: 6100 });
  const b1 = tweet({
    id: B1, user: BIMA, minutes: 31, lead: '@rarabuilds ', text: 'Curious which one handled threads. Mine kept answering the last post as if the rest never happened.',
    replyTo: { id: R0, user: RARA }, conversation: R0, mentions: [mention(RARA, 0)], metrics: { replies: 1, reposts: 0, likes: 12 }, views: 900,
  });
  const fLead = '@bimawks ';
  const fText = "None of them, really. They read the post, not the conversation. Here's what that looks like in the wild.";
  const fLink = 'https://t.co/FoCaLpIc01';
  const focal = tweet({
    id: FOCAL, user: RARA, minutes: 12, lead: fLead, text: fText, trail: ` ${fLink}`, replyTo: { id: B1, user: BIMA }, conversation: R0, mentions: [mention(BIMA, 0)],
    media: [photo({ tco: fLink, owner: 'rarabuilds', id: FOCAL, file: 'https://pbs.twimg.com/media/GzRaRaFocal01.jpg', alt: 'Screenshot: a detailed seven-post thread, answered with a generic reply four seconds later', at: cp(fLead + fText) + 1 })],
    metrics: { replies: 18, reposts: 42, likes: 310, quotes: 7, bookmarks: 25 }, views: 12034,
  });
  const s1 = tweet({ id: S1, user: RARA, minutes: 11, text: 'What worked for us: read the whole thread first, then draft.', replyTo: { id: FOCAL, user: RARA }, conversation: R0, metrics: { replies: 1, reposts: 3, likes: 64 }, views: 4000 });
  const s2 = tweet({ id: S2, user: RARA, minutes: 10, text: 'And show the reading before the draft. If the reading is wrong, the reply will be too.', replyTo: { id: S1, user: RARA }, conversation: R0, metrics: { replies: 0, reposts: 2, likes: 51 }, views: 3500 });
  const n1 = tweet({ id: N1, user: NADIA, minutes: 9, lead: '@rarabuilds ', text: 'This is the whole problem in one screenshot.', replyTo: { id: FOCAL, user: RARA }, conversation: R0, mentions: [mention(RARA, 0)], metrics: { replies: 1, reposts: 4, likes: 88 }, views: 5200 });
  const r2 = tweet({ id: R2, user: RARA, minutes: 8, lead: '@nadiaputri ', text: 'Ha, exactly.', replyTo: { id: N1, user: NADIA }, conversation: R0, mentions: [mention(NADIA, 0)], metrics: { replies: 0, reposts: 0, likes: 9 }, views: 700 });

  return {
    data: {
      threaded_conversation_with_injections_v2: {
        instructions: [
          {
            type: 'TimelineAddEntries',
            entries: [
              itemEntry(`tweet-${R0}`, r0),
              itemEntry(`tweet-${B1}`, b1),
              itemEntry(`tweet-${FOCAL}`, focal),
              moduleEntry(`conversationthread-${S1}`, [[`conversationthread-${S1}-tweet-${S1}`, tweetItem(s1)], [`conversationthread-${S1}-tweet-${S2}`, tweetItem(s2)]], 'VerticalConversation'),
              moduleEntry(`conversationthread-${N1}`, [[`conversationthread-${N1}-tweet-${N1}`, tweetItem(n1)], [`conversationthread-${N1}-tweet-${R2}`, tweetItem(r2)]], 'VerticalConversation'),
              cursor(`cursor-bottom-${snow(0, 6)}`, 'Bottom'),
            ],
          },
          { type: 'TimelineTerminateTimeline', direction: 'Top' },
        ],
      },
    },
  };
}

// ------------------------------------------------------------------ CreateTweet

function createTweet() {
  const id = snow(1, 8);
  const lead = '@rarabuilds ';
  const reply = tweet({
    id, user: ADE, minutes: 1, lead, text: 'Agreed. The last post is usually the least informative part of a thread.',
    replyTo: { id: FOCAL, user: RARA }, conversation: R0, mentions: [mention(RARA, 0)], metrics: { replies: 0, reposts: 0, likes: 0 },
    extra: { unmention_info: {} },
  });
  // CreateTweet results come without __typename.
  delete reply.__typename;
  return { data: { create_tweet: { tweet_results: { result: reply } } } };
}

// ------------------------------------------------------------------ NotificationsTimeline

function notificationsTimeline() {
  const ADE0 = snow(95, 1);
  const L1 = snow(8, 2);
  const Z1 = snow(41, 2);
  const lukman = tweet({
    id: L1, user: LUKMAN, minutes: 8, lang: 'in', lead: '@adenaufal ', text: 'Bisa baca thread yang campur Indo-Inggris nggak? Timeline gue setengah-setengah.',
    replyTo: { id: ADE0, user: ADE }, conversation: ADE0, mentions: [mention(ADE, 0)], metrics: { replies: 0, reposts: 0, likes: 3 }, views: 180,
  });
  const zText = '@adenaufal Kotodama udah bisa dipakai di Windows belum? Pengen coba buat balas thread kerjaan.';
  const zhafir = tweet({ id: Z1, user: ZHAFIR, minutes: 41, lang: 'in', text: zText, mentions: [mention(ADE, 0)], metrics: { replies: 0, reposts: 0, likes: 2 }, views: 95 });
  const followed = {
    entryId: `notification-${b64('follow:1500000000000000009').replace(/=/g, '')}`,
    sortIndex: snow(70, 3),
    content: {
      entryType: 'TimelineTimelineItem',
      __typename: 'TimelineTimelineItem',
      itemContent: {
        itemType: 'TimelineNotification',
        __typename: 'TimelineNotification',
        id: 'follow-1500000000000000009',
        notification_icon: 'person_icon',
        rich_message: { rtl: false, text: 'Ayu Lestari followed you', entities: [{ fromIndex: 0, toIndex: 11, ref: { type: 'TimelineRichTextUser', user_results: { result: AYU } } }] },
        notification_url: { url: 'https://x.com/ayulestari', urlType: 'ExternalUrl' },
        template: { __typename: 'TimelineNotificationAggregateUserActions', target_objects: [], from_users: [{ __typename: 'TimelineNotificationUserRef', user_results: { result: AYU } }] },
        timestamp_ms: String(BASE - 70 * 60_000),
      },
      clientEventInfo: { component: 'urt', element: 'users_followed_you', details: { notificationDetails: { impressionId: 'ab12cd34', metadata: 'ef56' } } },
    },
  };
  return {
    data: {
      viewer_v2: {
        user_results: {
          result: {
            ...ADE,
            notification_timeline: {
              id: b64('NotificationTimeline:Mentions'),
              timeline: {
                instructions: [
                  { type: 'TimelineClearCache' },
                  {
                    type: 'TimelineAddEntries',
                    entries: [
                      cursor(`cursor-top-${snow(0, 9)}`, 'Top'),
                      itemEntry(`notification-${L1}`, lukman),
                      itemEntry(`notification-${Z1}`, zhafir),
                      followed,
                      cursor(`cursor-bottom-${snow(0, 10)}`, 'Bottom'),
                    ],
                  },
                ],
              },
            },
          },
        },
      },
    },
  };
}

// ------------------------------------------------------------------ write

/** JSON with everything outside printable ASCII escaped, so no invisible character lands in a file. */
function asciiJson(value) {
  return `${JSON.stringify(value, null, 2).replace(/[^\x20-\x7e\n]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`)}\n`;
}

mkdirSync(OUT, { recursive: true });
for (const [name, data] of [
  ['home-timeline.json', homeTimeline()],
  ['tweet-detail.json', tweetDetail()],
  ['create-tweet.json', createTweet()],
  ['notifications-timeline.json', notificationsTimeline()],
]) {
  const text = asciiJson(data);
  JSON.parse(text);
  writeFileSync(join(OUT, name), text, 'utf8');
  console.log(name, text.length);
}
console.log('ids', { R0, B1, FOCAL, S1, S2, N1, R2 });
