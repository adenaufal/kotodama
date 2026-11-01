// Parser for the responses X's own web client receives (GraphQL timelines,
// TweetDetail, CreateTweet, user lookups). Pure: JSON in, sanitized Posts out.
// Nothing here fetches anything. Unit-tested against the synthetic fixtures in
// __fixtures__, which follow X's 2025–2026 response shapes.
//
// Everything parsed from X is untrusted text: every string goes through
// sanitize.ts, and image URLs are kept only for https pbs/abs.twimg.com.

import type { Author, Conversation, Media, Metrics, Post } from '@shared/types';
import { LIMITS, cleanCount, cleanHandle, cleanId, cleanImageUrl, cleanLang, cleanLine, cleanLinkUrl, cleanText } from './sanitize';
import { statusIdFromHref } from './urls';

export interface ParseOptions {
  /** capturedAt for every post. Defaults to now. */
  now?: Date;
}

export interface ParseResult {
  /** Posts the response carried as timeline entries, in response order. Ads left out. */
  posts: Post[];
  /** Every user the response described: post authors and standalone user objects. */
  users: Author[];
}

type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj | undefined => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : undefined);
const objs = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj).filter((o): o is Obj => !!o) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Bounds for one response, so a huge or odd payload can't stall the main process. */
const MAX_DEPTH = 80;
const MAX_NODES = 250_000;
const MAX_MEDIA = 4;
const MAX_MENTIONS = 20;
const MAX_ANCESTORS = 10;
const MAX_AUTHOR_THREAD = 5;

interface Ctx {
  capturedAt: string;
  posts: Map<string, Post>;
  users: Map<string, Author>;
  budget: number;
}

/** Every post and user in any X response. */
export function parseResponse(json: unknown, options: ParseOptions = {}): ParseResult {
  const ctx: Ctx = { capturedAt: (options.now ?? new Date()).toISOString(), posts: new Map(), users: new Map(), budget: MAX_NODES };
  const rest = obj(obj(json)?.globalObjects);
  if (rest) readRestObjects(rest, ctx);
  else walk(json, ctx, 0);
  for (const p of ctx.posts.values()) {
    addUser(ctx, p.author);
    if (p.repostedBy) addUser(ctx, p.repostedBy);
    if (p.quoted) addUser(ctx, p.quoted.author);
  }
  return { posts: [...ctx.posts.values()], users: [...ctx.users.values()] };
}

/** The post a CreateTweet / CreateNoteTweet response confirms, or null. */
export function parseCreateTweet(json: unknown, options: ParseOptions = {}): Post | null {
  const data = obj(obj(json)?.data);
  const result = obj(obj(obj(data?.create_tweet ?? data?.notetweet_create)?.tweet_results)?.result);
  const capturedAt = (options.now ?? new Date()).toISOString();
  if (result) return parseTweet(result, capturedAt, { quote: true, repost: false });
  return parseResponse(json, options).posts[0] ?? null;
}

/** The thread around `focalId` from a TweetDetail response, or null if the post isn't in it. */
export function parseConversation(json: unknown, focalId: string, options: ParseOptions = {}): Conversation | null {
  return conversationFrom(parseResponse(json, options).posts, focalId);
}

/**
 * focal: the requested post. ancestors: the inReplyTo chain, oldest first, the
 * 10 nearest. authorThread: the author's own continuation under the focal
 * post (reply to the focal, then reply to that, ...), at most 5.
 */
export function conversationFrom(posts: Post[], focalId: string): Conversation | null {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const focal = byId.get(focalId);
  if (!focal) return null;
  const used = new Set([focal.id]);

  const ancestors: Post[] = [];
  for (let cur = focal; cur.inReplyTo && ancestors.length < MAX_ANCESTORS; ) {
    const parent = byId.get(cur.inReplyTo.id);
    if (!parent || used.has(parent.id)) break;
    used.add(parent.id);
    ancestors.unshift(parent);
    cur = parent;
  }

  const authorThread: Post[] = [];
  for (let cur = focal; authorThread.length < MAX_AUTHOR_THREAD; ) {
    const next = posts
      .filter((p) => p.inReplyTo?.id === cur.id && p.author.id === focal.author.id && !used.has(p.id))
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))[0];
    if (!next) break;
    used.add(next.id);
    authorThread.push(next);
    cur = next;
  }

  return { focal, ancestors, authorThread, complete: true };
}

// ------------------------------------------------------------------ walking

function walk(node: unknown, ctx: Ctx, depth: number): void {
  if (node === null || typeof node !== 'object' || depth > MAX_DEPTH || --ctx.budget < 0) return;
  if (Array.isArray(node)) {
    for (const item of node) walk(item, ctx, depth + 1);
    return;
  }
  const o = node as Obj;
  // Ads: promoted timeline entries ("promoted-tweet-…") and promoted items.
  if (typeof o.entryId === 'string' && o.entryId.startsWith('promoted')) return;
  if (o.promotedMetadata) return;

  const type = o.__typename;
  if (type === 'Tweet' || type === 'TweetWithVisibilityResults') {
    const post = parseTweet(o, ctx.capturedAt, { quote: true, repost: true });
    if (post && !ctx.posts.has(post.id)) ctx.posts.set(post.id, post);
    // Quoted and reposted posts are read inside their parent, not as entries.
    return;
  }
  if (type === 'User') {
    const user = parseUser(o);
    if (user) addUser(ctx, user);
    // Keep walking: profile and notification timelines live inside a user object.
  }
  for (const key of Object.keys(o)) walk(o[key], ctx, depth + 1);
}

function addUser(ctx: Ctx, user: Author): void {
  if (!ctx.users.has(user.id)) ctx.users.set(user.id, user);
}

/**
 * The older REST shape (/i/api/2/notifications/*.json): tweets and users keyed
 * by id under globalObjects. Rebuilt into the GraphQL tweet shape and parsed
 * the same way.
 */
function readRestObjects(g: Obj, ctx: Ctx): void {
  const tweets = obj(g.tweets) ?? {};
  const users = obj(g.users) ?? {};
  const asResult = (id: string, depth: number): Obj | undefined => {
    const t = obj(tweets[id]);
    if (!t) return undefined;
    const u = obj(users[str(t.user_id_str)]);
    const legacy: Obj = { ...t };
    const reposted = depth === 0 ? cleanId(t.retweeted_status_id_str) : undefined;
    const inner = reposted ? asResult(reposted, depth + 1) : undefined;
    if (inner) legacy.retweeted_status_result = { result: inner };
    const quotedId = depth < 2 ? cleanId(t.quoted_status_id_str) : undefined;
    const quoted = quotedId ? asResult(quotedId, 2) : undefined;
    return {
      __typename: 'Tweet',
      rest_id: str(t.id_str),
      core: { user_results: { result: u ? { __typename: 'User', rest_id: str(u.id_str), legacy: u } : undefined } },
      legacy,
      ...(quoted ? { quoted_status_result: { result: quoted } } : {}),
    };
  };
  const nested = new Set<string>();
  for (const t of Object.values(tweets)) {
    for (const key of ['quoted_status_id_str', 'retweeted_status_id_str']) {
      const id = cleanId(obj(t)?.[key]);
      if (id) nested.add(id);
    }
  }
  for (const id of Object.keys(tweets)) {
    if (nested.has(id) || --ctx.budget < 0) continue;
    const result = asResult(id, 0);
    const post = result && parseTweet(result, ctx.capturedAt, { quote: true, repost: true });
    if (post && !ctx.posts.has(post.id)) ctx.posts.set(post.id, post);
  }
  for (const u of Object.values(users)) {
    const user = parseUser({ __typename: 'User', rest_id: obj(u)?.id_str, legacy: u });
    if (user) addUser(ctx, user);
  }
}

// ------------------------------------------------------------------ tweets

interface TweetOptions {
  /** Read quoted_status_result into post.quoted (one level deep only). */
  quote: boolean;
  /** Read retweeted_status_result: the reposted post becomes the Post. */
  repost: boolean;
}

function unwrapTweet(o: Obj): Obj | undefined {
  if (o.__typename === 'TweetWithVisibilityResults') return obj(o.tweet);
  if (o.__typename === 'Tweet' || (o.__typename === undefined && obj(o.legacy) && o.rest_id !== undefined)) return o;
  return undefined; // TweetTombstone, TweetUnavailable, …
}

function parseTweet(raw: Obj, capturedAt: string, opts: TweetOptions): Post | null {
  const t = unwrapTweet(raw);
  const legacy = obj(t?.legacy);
  if (!t || !legacy) return null;
  const id = cleanId(t.rest_id) ?? cleanId(legacy.id_str);
  const author = parseUser(obj(obj(obj(t.core)?.user_results)?.result));
  if (!id || !author) return null;

  // A repost: the reposted post is the one worth answering. Remember who reposted it.
  const reposted = obj(obj(legacy.retweeted_status_result)?.result);
  if (reposted) {
    if (!opts.repost) return null;
    const inner = parseTweet(reposted, capturedAt, { quote: opts.quote, repost: false });
    return inner ? { ...inner, repostedBy: author } : null;
  }

  const entities = obj(legacy.entities);
  const note = obj(obj(obj(t.note_tweet)?.note_tweet_results)?.result);
  const urls = [...objs(entities?.urls), ...objs(obj(note?.entity_set)?.urls)];
  const mediaEntities = objs(obj(legacy.extended_entities)?.media ?? entities?.media);

  const quotedRaw = opts.quote ? obj(obj(t.quoted_status_result)?.result) : undefined;
  const quoted = (quotedRaw && parseTweet(quotedRaw, capturedAt, { quote: false, repost: false })) || undefined;
  const quotedId = quoted?.id ?? cleanId(legacy.quoted_status_id_str);
  // An X Article attached to the post: shown as its card, like a link preview.
  const article = obj(obj(obj(t.article)?.article_results)?.result);

  // t.co links that stand for something shown another way: the attached
  // media, the quoted post, the article, and the post itself (a long post's
  // "show more"). They come off the end of the text and stay out of `links`.
  const pointsHere = (href: unknown) => {
    const target = statusIdFromHref(str(href));
    if (target) return target === id || target === quotedId;
    return !!article && ARTICLE_LINK.test(str(href));
  };
  const hidden = new Set<string>();
  for (const m of mediaEntities) if (typeof m.url === 'string') hidden.add(m.url);
  const permalink = obj(t.quoted_status_permalink) ?? obj(legacy.quoted_status_permalink);
  if (typeof permalink?.url === 'string') hidden.add(permalink.url);
  for (const u of urls) {
    if (typeof u.url === 'string' && pointsHere(u.expanded_url)) hidden.add(u.url);
  }

  const text = cleanText(expandLinks(stripTrailingLinks(displayText(legacy, note), hidden), urls));

  const links: Post['links'] = [];
  for (const u of urls) {
    const url = cleanLinkUrl(u.expanded_url);
    if (!url || pointsHere(url) || links.some((l) => l.url === url)) continue;
    links.push({ url, display: cleanLine(u.display_url, LIMITS.linkDisplay) || url.replace(/^https?:\/\//, '') });
  }

  const replyId = cleanId(legacy.in_reply_to_status_id_str);
  const replyHandle = cleanHandle(legacy.in_reply_to_screen_name);
  const views = cleanCount(obj(t.views)?.count);
  const bookmarks = cleanCount(legacy.bookmark_count);
  const metrics: Metrics = {
    replies: cleanCount(legacy.reply_count) ?? 0,
    reposts: cleanCount(legacy.retweet_count) ?? 0,
    likes: cleanCount(legacy.favorite_count) ?? 0,
    quotes: cleanCount(legacy.quote_count) ?? 0,
    ...(views !== undefined ? { views } : {}),
    ...(bookmarks !== undefined ? { bookmarks } : {}),
  };

  return compact<Post>({
    id,
    url: `https://x.com/${author.handle}/status/${id}`,
    author,
    text,
    lang: cleanLang(legacy.lang),
    createdAt: parseXDate(legacy.created_at) ?? snowflakeDate(id, Date.parse(capturedAt)) ?? capturedAt,
    metrics,
    media: parseMedia(mediaEntities),
    links,
    mentions: mentionsIn(text, [...objs(entities?.user_mentions), ...objs(obj(note?.entity_set)?.user_mentions)]),
    inReplyTo: replyId ? compact({ id: replyId, handle: replyHandle || undefined }) : undefined,
    conversationId: cleanId(legacy.conversation_id_str),
    quoted,
    card: parseCard(obj(t.card), urls) ?? articleCard(article),
    capturedAt,
    sources: [],
  });
}

/** x.com/i/article/<id>, as X links an Article from the post that carries it. */
const ARTICLE_LINK = /^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/i\/article\/\d{1,25}(?:[/?#]|$)/i;

function articleCard(article: Obj | undefined): Post['card'] | undefined {
  const title = cleanLine(article?.title, LIMITS.cardTitle);
  const id = cleanId(article?.rest_id);
  if (!title) return undefined;
  return compact({ title, domain: 'x.com', url: id ? `https://x.com/i/article/${id}` : undefined });
}

/**
 * The text X shows. Long posts: note_tweet's text. Otherwise legacy.full_text
 * cut to display_text_range, which hides the leading reply @mentions and the
 * trailing media link. The range is applied only when what it hides really is
 * mentions (before) and t.co links (after), so a shifted range never eats words.
 */
function displayText(legacy: Obj, note: Obj | undefined): string {
  const chars = Array.from(decodeEntities(str(legacy.full_text)));
  const range = Array.isArray(legacy.display_text_range) ? legacy.display_text_range : [];
  const n = chars.length;
  let start = typeof range[0] === 'number' ? Math.min(Math.max(0, Math.trunc(range[0])), n) : 0;
  let end = typeof range[1] === 'number' ? Math.min(Math.max(start, Math.trunc(range[1])), n) : n;
  const lead = chars.slice(0, start).join('');
  if (!/^(?:\s*@\w{1,20})*\s*$/.test(lead)) start = 0;
  if (!/^(?:\s*https?:\/\/t\.co\/\w+)*\s*$/.test(chars.slice(end).join(''))) end = n;

  if (note && typeof note.text === 'string') {
    const full = decodeEntities(note.text);
    // Some long replies repeat the reply mentions at the start of the note text.
    return start > 0 && full.startsWith(lead) ? full.slice(lead.length) : full;
  }
  return chars.slice(start, end).join('');
}

/** X escapes only these three in post text. One pass, so "&amp;lt;" stays "&lt;". */
function decodeEntities(s: string): string {
  return s.replace(/&(amp|lt|gt);/g, (_, e: string) => (e === 'amp' ? '&' : e === 'lt' ? '<' : '>'));
}

function stripTrailingLinks(text: string, hidden: Set<string>): string {
  let out = text.trimEnd();
  for (;;) {
    const m = /\s*(https?:\/\/t\.co\/\w+)$/.exec(out);
    if (!m || !hidden.has(m[1])) return out;
    out = out.slice(0, m.index).trimEnd();
  }
}

/** t.co → the real URL, from the post's own url entities. Unknown t.co links stay as they are. */
function expandLinks(text: string, urls: Obj[]): string {
  const map = new Map<string, string>();
  for (const u of urls) {
    const long = cleanLinkUrl(u.expanded_url);
    if (typeof u.url === 'string' && long) map.set(u.url, long);
  }
  return map.size ? text.replace(/https?:\/\/t\.co\/\w+/g, (s) => map.get(s) ?? s) : text;
}

/** Handles mentioned in the visible text, without @. Entities when X sent them, else the text itself. */
function mentionsIn(text: string, entities: Obj[]): string[] {
  const out: string[] = [];
  const add = (h: string) => {
    if (h && out.length < MAX_MENTIONS && !out.some((o) => o.toLowerCase() === h.toLowerCase())) out.push(h);
  };
  if (entities.length) {
    for (const e of entities) {
      const h = cleanHandle(e.screen_name);
      // Only the ones still in the text: the hidden reply mentions don't count.
      if (h && new RegExp(`(?:^|[^\\w@/])@${h}(?!\\w)`, 'i').test(text)) add(h);
    }
  } else {
    for (const m of text.matchAll(/(?:^|[^\w@/])@(\w{1,15})(?!\w)/g)) add(m[1]);
  }
  return out;
}

function parseMedia(list: Obj[]): Media[] {
  const out: Media[] = [];
  for (const m of list) {
    if (out.length >= MAX_MEDIA) break;
    const kind = m.type === 'photo' ? 'photo' : m.type === 'video' ? 'video' : m.type === 'animated_gif' ? 'gif' : undefined;
    // Photos: the image. Video and GIF: media_url_https is the poster frame.
    const url = cleanImageUrl(m.media_url_https);
    if (!kind || !url || out.some((o) => o.url === url)) continue;
    const info = obj(m.original_info);
    out.push(
      compact<Media>({
        kind,
        url,
        alt: cleanText(m.ext_alt_text, LIMITS.alt) || undefined,
        width: cleanCount(info?.width),
        height: cleanCount(info?.height),
      }),
    );
  }
  return out;
}

function parseCard(card: Obj | undefined, urls: Obj[]): Post['card'] | undefined {
  const legacy = obj(card?.legacy);
  if (!legacy) return undefined;
  const values = new Map<string, string>();
  if (Array.isArray(legacy.binding_values)) {
    for (const b of objs(legacy.binding_values)) {
      const v = obj(b.value)?.string_value;
      if (typeof b.key === 'string' && typeof v === 'string') values.set(b.key, v);
    }
  } else {
    for (const [k, b] of Object.entries(obj(legacy.binding_values) ?? {})) {
      const v = obj(b)?.string_value;
      if (typeof v === 'string') values.set(k, v);
    }
  }
  const short = values.get('card_url') || str(legacy.url) || str(card?.rest_id);
  const result = compact({
    title: cleanLine(values.get('title'), LIMITS.cardTitle) || undefined,
    domain: cleanLine(values.get('domain') || values.get('vanity_url'), LIMITS.domain) || undefined,
    url: cleanLinkUrl(expandLinks(short, urls)),
  });
  return Object.keys(result).length ? result : undefined;
}

// ------------------------------------------------------------------ users

/**
 * X user objects. The 2026 shape has no legacy block: core.screen_name/name,
 * avatar.image_url, relationship_counts.followers, relationship_perspectives.
 * The older shape keeps all of it under legacy. Both are read.
 */
export function parseUser(u: Obj | undefined): Author | null {
  if (!u || (u.__typename !== undefined && u.__typename !== 'User')) return null;
  const core = obj(u.core);
  const legacy = obj(u.legacy);
  const id = cleanId(u.rest_id) ?? cleanId(legacy?.id_str);
  const handle = cleanHandle(core?.screen_name ?? legacy?.screen_name);
  if (!id || !handle) return null;
  const rel = obj(u.relationship_perspectives);
  const flag = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
  return compact<Author>({
    id,
    handle,
    name: cleanLine(core?.name ?? legacy?.name, LIMITS.name) || handle,
    avatar: cleanImageUrl(obj(u.avatar)?.image_url ?? legacy?.profile_image_url_https),
    verified: u.is_blue_verified === true || legacy?.ext_is_blue_verified === true || legacy?.verified === true || obj(u.verification)?.verified === true,
    followers: cleanCount(obj(u.relationship_counts)?.followers ?? legacy?.followers_count),
    following: rel ? rel.following === true : flag(legacy?.following),
    followsYou: rel ? rel.followed_by === true : flag(legacy?.followed_by),
    protected: flag(obj(u.privacy)?.protected ?? legacy?.protected),
  });
}

// ------------------------------------------------------------------ dates

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Sat Oct 31 09:48:30 +0000 2026" (or ISO) → ISO. */
export function parseXDate(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined;
  const m = /^[A-Za-z]{3} ([A-Za-z]{3}) (\d{1,2}) (\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2}) (\d{4})$/.exec(input.trim());
  let t: number;
  if (m) {
    const month = MONTHS.indexOf(m[1]);
    if (month < 0) return undefined;
    const offsetMin = (m[6] === '-' ? -1 : 1) * (Number(m[7]) * 60 + Number(m[8]));
    t = Date.UTC(Number(m[9]), month, Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])) - offsetMin * 60_000;
  } else {
    if (!/^\d{4}-\d{2}-\d{2}T/.test(input)) return undefined;
    t = Date.parse(input);
  }
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

const SNOWFLAKE_EPOCH = 1288834974657n;

/** Post ids are snowflakes: the creation time is in the high bits. */
export function snowflakeDate(id: string, notAfter: number): string | undefined {
  try {
    const ms = Number((BigInt(id) >> 22n) + SNOWFLAKE_EPOCH);
    return ms > Number(SNOWFLAKE_EPOCH) && ms <= notAfter + 60_000 ? new Date(ms).toISOString() : undefined;
  } catch {
    return undefined;
  }
}

/** Drop undefined fields, so parsed objects carry only what X said. */
function compact<T extends object>(o: T): T {
  for (const key of Object.keys(o) as (keyof T)[]) if (o[key] === undefined) delete o[key];
  return o;
}
