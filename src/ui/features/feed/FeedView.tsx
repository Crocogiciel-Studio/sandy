import { useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { SessionHeader } from '../sessions/SessionHeader';
import type { SessionState } from '../sessions/session-state';
import { useAgentRetry } from '../terminal/use-agent-retry';
import { useBlockedHosts } from '../terminal/use-blocked-hosts';
import { BlockedHostCard } from './BlockedHostCard';
import { Composer, type CommandInsertion } from './Composer';
import { FeedTurn } from './FeedTurn';
import { openRequestsOf } from './feed-state';
import { turnsOf } from './feed-turns';
import type { FeedSession } from './open-feed';
import { RequestCard } from './RequestCard';
import { StatusBar } from './StatusBar';

// Within this distance of the bottom, the thread follows new entries.
const STICK_PX = 32;

// Stays mounted while hidden, like a terminal, so its scroll position and drafts survive switching sessions.
interface FeedViewProps {
  session: FeedSession;
  visible: boolean;
  ended: boolean;
  title: string;
  provisional: boolean;
  projectPath: string;
  state: SessionState;
  stateText: string;
  insertion?: CommandInsertion;
}

export function FeedView({ session, visible, ended, title, provisional, projectPath, state, stateText, insertion }: FeedViewProps) {
  const { feed, truncated } = useSyncExternalStore(session.subscribe, session.snapshot);
  const frame = useRef<HTMLDivElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const turns = useMemo(() => turnsOf(feed.items), [feed.items]);
  const requests = ended ? [] : openRequestsOf(feed);
  // Sent as a user message: a working agent queues it, an idle one starts a turn.
  const sendMessage = useCallback((text: string): void => void window.sandy.feed.send(session.id, { type: 'message', text }).catch(() => undefined), [session]);
  const blocked = useBlockedHosts(session.id, visible && !ended, useAgentRetry(state, sendMessage));

  useLayoutEffect(() => {
    const element = thread.current;
    if (element && visible && atBottom.current) element.scrollTop = element.scrollHeight;
  }, [feed, visible, requests.length, blocked.length, feed.tasks.length]);

  return (
    <div ref={frame} className="feed" data-state={ended ? 'ended' : 'running'} hidden={!visible}>
      <SessionHeader title={title} provisional={provisional} projectPath={projectPath} state={state} stateText={stateText} />
      <div
        ref={thread}
        className="feed-thread"
        onScroll={(event) => {
          const element = event.currentTarget;
          atBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < STICK_PX;
        }}
      >
        {truncated && <p className="feed-notice">Earlier messages were dropped: this session started before what is shown.</p>}
        {feed.items.length === 0 && !truncated && <p className="feed-notice">{ended ? 'The session ended before anything was said.' : 'Tell the agent what to do.'}</p>}
        {turns.map((turn, index) => (
          <FeedTurn key={turn.start} turn={turn} live={!ended && feed.activity !== 'waiting' && index === turns.length - 1} projectPath={projectPath} />
        ))}
      </div>
      <StatusBar feed={feed} ended={ended} />
      {requests.map((request) => (
        <RequestCard key={request.requestId} sessionId={session.id} request={request} />
      ))}
      {blocked.map((one) => (
        <BlockedHostCard key={one.host} blocked={one} />
      ))}
      <Composer sessionId={session.id} ended={ended} commands={feed.commands} dropTarget={frame} insertion={insertion} />
    </div>
  );
}
