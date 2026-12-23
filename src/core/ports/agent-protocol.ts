import type { FeedEvent, Reply } from '../domain/feed';
import type { LineStream } from './terminal-provider';

// One conversation with an agent over its structured stdio protocol.
// Codecs keep state (pending requests, conversation ids): replaying a history means feeding every
// `in` and `out` line, in order, to a fresh codec of the same session.
export interface AgentCodec {
  // The agent's argv, started in the sandbox on plain pipes.
  args(): string[];
  // Lines to write before anything else (a handshake), each without its newline.
  initialLines(): string[];
  // `in` lines are what was written to the agent: the caller decodes its own writes too,
  // so a live session and a replayed one go through the same events. Never throws.
  decode(stream: LineStream, line: string): FeedEvent[];
  // Lines to write, each without its newline. Throws when the reply targets no open request of this kind.
  encode(reply: Reply): string[];
  // The agent's id for this conversation, once it has said it, to resume it later.
  conversationId(): string | undefined;
}

export interface AgentProtocol {
  readonly agent: string;
  // `resumeId`: a conversation id from an earlier codec, to continue it.
  open(session: { cwd: string; resumeId?: string }): AgentCodec;
}
