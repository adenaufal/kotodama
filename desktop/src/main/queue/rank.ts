// Ranks the posts X loaded into "worth a reply". Runs locally on what columns
// already showed: no post leaves the PC until the user opens it, so ranking
// can't use the AI provider. Pure functions, unit-tested.

import { detectLang } from '@shared/antislop';
import { SOURCE_LABELS } from '@shared/queue';
import type { Post, QueueItem, QueueReason, QueueRules, SourceKind } from '@shared/types';

export { PICK_SCORE, SOURCE_LABELS } from '@shared/queue';

export interface RankContext {
  rules: QueueRules;
  viewer?: { id: string; handle: string };
  now: number;
  /** Queue items from the previous pass, to keep their state and addedAt. */
  previous: Map<string, QueueItem>;
  /** Columns the user paused: what they load doesn't count. */
  pausedColumns: Set<string>;
}

const FRESHNESS_HOURS: Record<QueueRules['freshness'], number> = { '1h': 1, '6h': 6, '24h': 24 };

const GIVEAWAY =
  /\b(give ?away|airdrop|promo code|discount code|use code|link in bio|dm (me|us) for|retweet (and|&) follow|follow (and|&) (rt|retweet)|rt (and|&|\+) follow|tag \d+ (friends|teman)|bagi-bagi|bagi2|undian|kuis berhadiah|diskon \d+%|giveaway)\b/i;

const QUESTION_ID = /\b(gimana|bagaimana|kenapa|mengapa|apa(kah)?|siapa|kapan|berapa|di ?mana|bisa\s+\S+.*\b(nggak|gak|ga|tidak)\b|ada yang|ada yg|rekomendasi|saran)\b/i;

export function rankPosts(posts: Iterable<Post>, ctx: RankContext): QueueItem[] {
  const items: QueueItem[] = [];
  for (const post of posts) {
    const item = rankPost(post, ctx);
    if (item) items.push(item);
  }
  return items.sort((a, b) => b.score - a.score || Date.parse(b.addedAt) - Date.parse(a.addedAt));
}

export function rankPost(post: Post, ctx: RankContext): QueueItem | null {
  const { rules, viewer, now } = ctx;
  const prev = ctx.previous.get(post.id);
  if (prev?.state === 'skipped' || prev?.state === 'replied') return prev;

  // Leave out
  if (viewer && (post.author.id === viewer.id || same(post.author.handle, viewer.handle))) return null;
  const sources = post.sources.filter((s) => s.kind !== 'post' && !(s.columnId && ctx.pausedColumns.has(s.columnId)));
  if (!sources.length && !prev) return null;
  const ageHours = (now - Date.parse(post.createdAt)) / 3.6e6;
  if (!(ageHours <= FRESHNESS_HOURS[rules.freshness])) return prev?.state === 'open' ? prev : null;
  const lang = postLang(post);
  if (rules.languages === 'en' && lang === 'id') return null;
  if (rules.languages === 'id' && lang === 'en') return null;
  if (rules.skip.bigThreads && post.metrics.replies >= 300) return null;
  if (rules.skip.giveaways && GIVEAWAY.test(post.text)) return null;
  if (!post.text.trim() && !post.media.length) return null;

  // Signals
  const reasons: QueueReason[] = [];
  let score = 0;
  const text = post.text;
  const isQuestion = /\?/.test(text) || QUESTION_ID.test(text);
  const mentionsYou = !!viewer && post.mentions.some((m) => same(m, viewer.handle));
  const repliesToYou = !!viewer && same(post.inReplyTo?.handle, viewer.handle);
  const fromMentions = sources.some((s) => s.kind === 'mentions');

  if ((mentionsYou || repliesToYou || fromMentions) && isQuestion && rules.prefer.questionsToYou) {
    reasons.push({ code: 'asked-you', label: 'Asked you directly' });
    score += 55;
  } else if (repliesToYou && rules.prefer.mentions) {
    reasons.push({ code: 'reply-to-you', label: 'Replied to you' });
    score += 40;
  } else if ((mentionsYou || fromMentions) && rules.prefer.mentions) {
    reasons.push({ code: 'mentions-you', label: 'Mentions you' });
    score += 35;
  }

  const topic = matchTopic(text, rules.topics);
  if (topic) {
    reasons.push({ code: 'topic', label: `Your topic: ${topic}`, topic });
    score += 22;
  }
  if (isQuestion && !reasons.some((r) => r.code === 'asked-you')) {
    reasons.push({ code: 'question', label: 'Asks a question' });
    score += topic ? 12 : 4;
  }

  if (post.author.following && post.author.followsYou) {
    reasons.push({ code: 'mutual', label: 'You follow each other' });
    if (rules.prefer.mutuals) score += 12;
  } else if (post.author.followsYou) {
    reasons.push({ code: 'follows-you', label: 'Follows you' });
    if (rules.prefer.mutuals) score += 6;
  }

  if (ageHours < 2 && post.metrics.replies < 40) {
    reasons.push({ code: 'fresh', label: 'Still early' });
    score += rules.prefer.fresh ? 12 : 4;
  }
  if (post.metrics.replies >= 60) {
    reasons.push({ code: 'big-thread', label: 'Big thread' });
    score += 3;
  } else if (post.metrics.replies < 5 && post.metrics.likes >= 10) {
    reasons.push({ code: 'few-replies', label: 'Few replies so far' });
    score += 5;
  }

  // A little weight for reach, and a slow fade with age.
  score += Math.min(8, Math.log10(post.metrics.likes + 1) * 2.5);
  score -= Math.min(10, ageHours * 0.4);

  const source = sources[0]?.kind ?? prev?.source ?? 'for-you';
  return {
    postId: post.id,
    score: Math.round(score * 10) / 10,
    reasons,
    summary: summarize(reasons, source),
    source,
    columnId: sources[0]?.columnId ?? prev?.columnId,
    state: prev?.state ?? 'new',
    addedAt: prev?.addedAt ?? new Date(now).toISOString(),
  };
}

/** The one line under the excerpt. */
export function summarize(reasons: QueueReason[], source: SourceKind): string {
  const has = (code: QueueReason['code']) => reasons.some((r) => r.code === code);
  if (has('asked-you')) return 'Asked you directly';
  if (has('reply-to-you')) return 'Replied to you';
  if (has('mentions-you')) return 'Mentions you';
  if (has('topic') && has('question')) return 'A question in your area';
  if (has('topic') && has('fresh')) return 'Your topic, and still early';
  if (has('topic') && has('few-replies')) return 'Your topic, few replies so far';
  if (has('topic')) return reasons.find((r) => r.code === 'topic')!.label;
  if (has('big-thread')) return 'Big thread, room for a specific take';
  if (has('mutual')) return 'Someone you follow back';
  if (has('few-replies')) return 'Few replies so far';
  if (has('question')) return 'Asks a question';
  if (has('fresh')) return 'Still early';
  return `From ${SOURCE_LABELS[source]}`;
}

/** 'en' | 'id' | 'other', from X's own language tag first, then a word count. */
export function postLang(post: Pick<Post, 'lang' | 'text'>): 'en' | 'id' | 'other' {
  if (post.lang === 'en') return 'en';
  if (post.lang === 'in' || post.lang === 'id') return 'id';
  const guess = detectLang(post.text);
  return guess === 'mixed' ? 'id' : guess;
}

/**
 * A topic matches when its words appear in the post. "AI tools" needs both
 * words; "AI tools, LLM" means either phrase. Longer words match by prefix,
 * so "startups" finds "startup" and "Indonesian" finds "Indonesia".
 */
export function matchTopic(text: string, topics: string[]): string | null {
  const words = tokenize(text);
  for (const topic of topics) {
    for (const alt of topic.split(/[,|]/)) {
      const parts = tokenize(alt).filter((w) => !STOP.has(w));
      if (!parts.length) continue;
      const need = parts.length <= 2 ? parts.length : parts.length - 1;
      const hits = parts.filter((p) => words.some((w) => wordMatches(w, p))).length;
      if (hits >= need) return topic.trim();
    }
  }
  return null;
}

function wordMatches(word: string, part: string): boolean {
  if (part.length <= 4) return word === part || word === `${part}s`;
  return word.startsWith(part.slice(0, Math.max(5, part.length - 2)));
}

function tokenize(s: string): string[] {
  return s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? [];
}

function same(a: string | undefined, b: string | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

const STOP = new Set(['the', 'a', 'an', 'and', 'of', 'for', 'in', 'on', 'to', 'yang', 'dan', 'di', 'ke', 'dari']);
