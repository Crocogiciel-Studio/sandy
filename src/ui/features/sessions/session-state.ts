import type { FeedSession } from '../feed/open-feed';
import type { TerminalSession } from '../terminal/Terminal';
import type { Activity } from '../terminal/session-activity';

// What a session is shown in: its terminal, or its formatted feed.
export type SessionHandle = { view: 'terminal'; session: TerminalSession } | { view: 'formatted'; session: FeedSession };

export type OpenSession = SessionInfo & SessionHandle;

interface SessionInfo {
  agent: string;
  // Agent name, numbered when several share a project, kept until the agent publishes a title.
  label: string;
  // Name the agent gave the session through its terminal title.
  title?: string;
  projectPath: string;
  exitCode?: number;
  // Agents with hooks or a formatted feed report one; the others stay `undefined`.
  activity?: Activity;
}

export const displayName = (one: OpenSession): string => one.title ?? one.label;
export const isProvisional = (one: OpenSession): boolean => one.title === undefined;
export const PROVISIONAL_HINT = "Provisional name: the agent has not named this session yet";

export type SessionState = Activity | 'running' | 'ended';

export const sessionState = (one: OpenSession): SessionState => (one.exitCode !== undefined ? 'ended' : (one.activity ?? 'running'));

export const STATE_TEXT: Record<SessionState, (one: OpenSession) => string> = {
  working: () => 'working',
  waiting: () => 'your turn',
  attention: () => 'permission',
  running: () => '',
  ended: (one) => `ended (${one.exitCode})`,
};
