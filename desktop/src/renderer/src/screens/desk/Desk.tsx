// Desk (SCREENS.md §5.2), ported from design/prototype/desk.html: the queue of
// posts worth a reply on the left; the open conversation laid out as a page,
// with Kotodama's reading in its margin and the reply growing in place as the
// next post.
//
// Keys, only while Desk shows and no overlay is open: J/K move and open, R
// goes to "What do you want to say?", E skips, Ctrl+Enter drafts (also from
// that field), Ctrl+Shift+I inserts the showing draft into X.
//
// Deep links (QA and screenshots): post=<id>, post=first (first in the tab),
// post=none; draft=1 drafts right away, with intent=<text> if given. The tab
// is the store's section: view=desk&section=mentions.

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { closeOverlay, deepLink, draftNow, get, insertNow, liveQueue, openPost, reportError, set, setAsk, useApp } from '@/lib/store';
import { ConversationSheet } from './Conversation';
import { InsertSheet } from './InsertSheet';
import { asTab, draftBlocked, inTab, nextAfter, step } from './model';
import { RulesPopover, VoicePopover } from './Popovers';
import { Queue } from './Queue';
import { flushDraftEdit } from './Reply';
import './desk.css';

/** The last deep link Desk acted on (store linkVersion). */
let handledLink = 0;

export function Desk() {
  const queue = useApp((s) => s.queue);
  const posts = useApp((s) => s.posts);
  const tab = asTab(useApp((s) => s.section));
  const openPostId = useApp((s) => s.openPostId);
  const insert = useApp((s) => s.insert);
  const linkVersion = useApp((s) => s.linkVersion);
  const live = useMemo(() => liveQueue(queue).filter((q) => posts[q.postId]), [queue, posts]);
  const visible = useMemo(() => live.filter((q) => inTab(q, tab)), [live, tab]);
  const ids = useMemo(() => visible.map((q) => q.postId), [visible]);
  useMinuteTick();

  // The list as it was while the open post was still in it: a posted reply
  // takes the post out of the queue before the insert event says "posted".
  const listWithOpen = useRef<string[]>([]);
  useEffect(() => {
    if (openPostId && ids.includes(openPostId)) listWithOpen.current = ids;
  }, [ids, openPostId]);

  const skip = (postId: string) => {
    void window.koto.desk.skip(postId).catch(reportError);
    openOrRest(nextAfter(postId, ids, ids));
  };

  // Posted on X: close the sheet without the "not posted yet" toast (main
  // already said "Posted on X") and move on to the next post.
  const onPosted = useEffectEvent((postId: string) => {
    set({ insert: null });
    if (get().overlay?.id === 'insert') closeOverlay();
    void window.koto.desk.closeInsert().catch(reportError);
    if (get().openPostId === postId) openOrRest(nextAfter(postId, listWithOpen.current, ids));
  });
  useEffect(() => {
    if (insert?.state === 'posted') onPosted(insert.postId);
  }, [insert]);

  const onLink = useEffectEvent(() => {
    // Desk remounts when the user comes back from another view; the hash hasn't changed, so don't redo it.
    if (linkVersion === handledLink) return;
    handledLink = linkVersion;
    const link = deepLink();
    const want = link.get('post');
    if (!want) return;
    if (want === 'none') {
      set({ openPostId: null });
      return;
    }
    const id = want === 'first' ? ids[0] ?? live[0]?.postId : want;
    if (!id) return;
    // openPost closes overlays, but post=first&open=rules wants both.
    const overlay = get().overlay;
    const opening = openPost(id);
    if (overlay) set({ overlay });
    const intent = link.get('intent');
    const draft = link.get('draft') === '1';
    void opening.then(() => {
      const s = get();
      // An id main doesn't know: the error toast has shown, so don't sit on a spinner.
      if (s.openPostId === id && !s.conversations[id] && !s.posts[id]) set({ openPostId: null });
      else if (draft) {
        if (intent !== null) setAsk(id, { intent });
        void draftNow(id);
      } else if (link.get('open') === 'insert' && s.drafts[id]?.drafts.length) {
        // open=insert on a post with drafts runs the real Insert, not an empty sheet.
        void insertNow(id);
      }
    });
  });
  useEffect(() => onLink(), [linkVersion]);

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const s = get();
    if (s.overlay || s.view !== 'desk' || e.defaultPrevented || e.altKey || e.metaKey) return;
    const open = s.openPostId;
    const key = e.key.toLowerCase();
    const target = e.target instanceof HTMLElement ? e.target : null;
    const typing = !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

    if (e.ctrlKey) {
      const ds = open ? s.drafts[open] : undefined;
      if (key === 'enter' && !e.shiftKey && open && (!typing || target?.id === 'intent')) {
        e.preventDefault();
        if (ds?.status !== 'drafting' && !draftBlocked(s.keys[s.settings.ai.provider])) void draftNow(open);
      } else if (key === 'i' && e.shiftKey && open) {
        e.preventDefault();
        if (ds && ds.status !== 'drafting' && ds.drafts[ds.index]) {
          flushDraftEdit();
          void insertNow(open);
        }
      }
      return;
    }
    if (e.shiftKey || typing || e.repeat) return;
    if (key === 'j' || key === 'k') {
      const to = step(ids, open, key === 'j' ? 1 : -1);
      if (to && to !== open) {
        e.preventDefault();
        void openPost(to);
      }
    } else if (key === 'r') {
      e.preventDefault();
      if (open) focusIntent();
      else if (ids[0]) {
        void openPost(ids[0]);
        // The ask bar mounts with the conversation.
        window.setTimeout(focusIntent, 0);
      }
    } else if (key === 'e' && open) {
      e.preventDefault();
      skip(open);
    }
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  return (
    <>
      <Queue live={live} visible={visible} tab={tab} openPostId={openPostId} />
      <ConversationSheet postId={openPostId} queueEmpty={!live.length} onSkip={skip} />
      <RulesPopover />
      <VoicePopover />
      <InsertSheet />
    </>
  );
}

function openOrRest(postId: string | null): void {
  if (postId) void openPost(postId);
  else set({ openPostId: null });
}

function focusIntent(): void {
  document.getElementById('intent')?.focus();
}

/** Re-render once a minute so "12m" ages into "13m". */
function useMinuteTick(): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);
}
