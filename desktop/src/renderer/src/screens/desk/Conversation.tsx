// The conversation sheet: the open post laid out as a page with Kotodama's
// reading in its margin and the reply growing in place, problem banners on
// top and the ask bar underneath. With nothing open it says how to start.

import { useMemo, useRef, useState } from 'react';
import { PROVIDERS } from '@shared/models';
import type { Conversation, DraftSet, Provider, Reading, ReadingNote, XSession } from '@shared/types';
import { Icon } from '@/components/Icon';
import { Banner, Empty, Kbd, Spinner } from '@/components/ui';
import { navigate, openOverlay, reportError, useApp } from '@/lib/store';
import { AskBar } from './AskBar';
import { Notes } from './Notes';
import { ReplyPost } from './Reply';
import { ThreadView } from './Thread';
import { anchorNotes, draftBlocked, keyIssue, sourceLabel, type KeyIssue } from './model';

const NO_NOTES: ReadingNote[] = [];

export function ConversationSheet({ postId, queueEmpty, onSkip }: { postId: string | null; queueEmpty: boolean; onSkip: (postId: string) => void }) {
  return (
    <section className="sheet cv" aria-label="Conversation">
      {postId ? <OpenPost key={postId} postId={postId} onSkip={onSkip} /> : <Resting queueEmpty={queueEmpty} />}
    </section>
  );
}

function Resting({ queueEmpty }: { queueEmpty: boolean }) {
  return (
    <>
      <header className="sh">
        <h2>Conversation</h2>
      </header>
      <div className="body center">
        {queueEmpty ? (
          <Empty
            icon="check"
            title="Nothing waiting for a reply"
            actions={
              <button type="button" className="btn btn-s" onClick={() => navigate('deck')}>
                <Icon name="cols" />
                Open Deck
              </button>
            }
          >
            <p>New picks show up as X loads posts in your columns. Kotodama doesn't go looking on its own.</p>
          </Empty>
        ) : (
          <Empty icon="desk" title="Pick a post to read it here">
            <p>You'll see the whole conversation, Kotodama's reading in the margin, and room for your reply.</p>
            <p className="kbds">
              <Kbd>J</Kbd>
              <Kbd>K</Kbd>
              <span>Move</span>
              <Kbd>R</Kbd>
              <span>Reply</span>
            </p>
          </Empty>
        )}
      </div>
    </>
  );
}

function OpenPost({ postId, onSkip }: { postId: string; onSkip: (postId: string) => void }) {
  const conversation = useApp((s) => s.conversations[postId]);
  const cached = useApp((s) => s.posts[postId]);
  const reading = useApp((s) => s.readings[postId]);
  const drafts = useApp((s) => s.drafts[postId]);
  const item = useApp((s) => s.queue.find((q) => q.postId === postId));
  const columns = useApp((s) => s.settings.columns);
  const provider = useApp((s) => s.settings.ai.provider);
  const key = useApp((s) => s.keys[provider]);
  const session = useApp((s) => s.session.status);
  // Until X's post page answers, the queue's copy of the post stands in for the thread.
  const convo = useMemo<Conversation | undefined>(
    () => conversation ?? (cached ? { focal: cached, ancestors: [], authorThread: [], complete: false } : undefined),
    [conversation, cached],
  );
  const src = sourceLabel(item, convo?.focal, columns);

  return (
    <>
      <header className="sh">
        <h2>Conversation</h2>
        {src ? <span className="src">from {src}</span> : null}
        <span className="grow" />
        <button type="button" className="btn btn-g" onClick={() => onSkip(postId)}>
          Skip<span className="kbd">E</span>
        </button>
        <button type="button" className="btn btn-s" onClick={() => void window.koto.desk.openOnX(postId).catch(reportError)}>
          <Icon name="ext" />
          Open on X
        </button>
      </header>
      <Banners session={session} issue={keyIssue(key, drafts)} provider={provider} />
      {convo ? (
        <Page postId={postId} convo={convo} reading={reading} drafts={drafts} />
      ) : (
        <div className="body center">
          <p className="opening">
            <Spinner />
            Opening the post…
          </p>
        </div>
      )}
      <AskBar postId={postId} drafting={drafts?.status === 'drafting'} blocked={draftBlocked(key)} />
    </>
  );
}

function Banners({ session, issue, provider }: { session: XSession['status']; issue: KeyIssue; provider: Provider }) {
  const signIn = (
    <button type="button" className="btn btn-s btn-sm" onClick={() => openOverlay('login')}>
      Sign in to X
    </button>
  );
  const aiSettings = (
    <button type="button" className="btn btn-s btn-sm" onClick={() => navigate('settings', 'ai')}>
      Open AI settings
    </button>
  );
  const name = PROVIDERS[provider].short;
  if (session !== 'expired' && session !== 'signed-out' && !issue) return null;
  return (
    <div className="banners">
      {session === 'expired' ? (
        <Banner kind="warn" icon="alert" action={signIn}>
          <b>Your x.com session ended.</b> Kotodama can't read new posts until you sign in again.
        </Banner>
      ) : null}
      {session === 'signed-out' ? (
        <Banner kind="warn" icon="alert" action={signIn}>
          <b>You're signed out of X.</b> Sign in to read the thread and open X's reply box.
        </Banner>
      ) : null}
      {issue === 'rejected' ? (
        <Banner kind="err" icon="key" action={aiSettings}>
          <b>{name} didn't accept your API key.</b> Drafting is paused. Your drafts so far are safe.
        </Banner>
      ) : null}
      {issue === 'missing' ? (
        <Banner kind="warn" icon="key" action={aiSettings}>
          <b>No {name} API key yet.</b> Add one to read posts and draft replies.
        </Banner>
      ) : null}
    </div>
  );
}

/** The reading page: thread and reply on the left, Kotodama's margin on the right. */
function Page({ postId, convo, reading, drafts }: { postId: string; convo: Conversation; reading?: Reading; drafts?: DraftSet }) {
  const [showEarlier, setShowEarlier] = useState(false);
  const [showLater, setShowLater] = useState(false);
  const account = useApp((s) => s.session.account);
  const offline = useApp((s) => s.demo);
  const readRef = useRef<HTMLDivElement>(null);
  const notes = reading && reading.status !== 'reading' ? reading.notes : NO_NOTES;
  const anchors = useMemo(() => anchorNotes(notes, { conversation: convo, showEarlier, showLater }), [notes, convo, showEarlier, showLater]);

  return (
    <div className="scroll">
      <div className="read" ref={readRef}>
        <ThreadView
          convo={convo}
          anchors={anchors}
          offline={offline}
          showEarlier={showEarlier}
          onShowEarlier={() => setShowEarlier(true)}
          showLater={showLater}
          onShowLater={() => setShowLater(true)}
        >
          <ReplyPost postId={postId} drafts={drafts} reading={reading} account={account} />
        </ThreadView>
        <Notes readRef={readRef} postId={postId} convo={convo} reading={reading} notes={notes} drafts={drafts} anchors={anchors} />
      </div>
    </div>
  );
}
