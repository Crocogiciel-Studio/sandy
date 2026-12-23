import { BrowserWindow, ipcMain } from 'electron';
import type { ActionResult, AttachFeedResult, FeedEvent as SentFeedEvent, Reply as SentReply } from '../../../contracts/api';
import { parseReply, type FeedEvent, type Reply } from '../../../core/domain/feed';
import type { AgentCodec, AgentProtocol } from '../../../core/ports/agent-protocol';
import type { LineStream, LiveTerminal, TerminalProvider } from '../../../core/ports/terminal-provider';

// The renderer sees the contracts' copy of the feed types: they must stay the same as core's.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
true satisfies Same<SentFeedEvent, FeedEvent> & Same<SentReply, Reply>;

interface FeedSession {
  agent: string;
  sandboxName: string;
  projectPath: string;
  resumeId?: string;
  // Unset until the session's history is decoded (after an app restart, or while re-attaching).
  codec?: AgentCodec;
  // Lines that arrived while `codec` was unset, decoded once it is set.
  queued: { stream: LineStream; line: string }[];
}

// The formatted sessions of this process, each decoded by one codec of its agent's protocol.
export interface FeedRegistry {
  // A session `openAgentSession` just started, with the events of its first lines.
  adopt(id: string, session: { agent: string; sandboxName: string; projectPath: string; resumeId?: string }, codec: AgentCodec, events: FeedEvent[]): void;
  // Pipe sessions only take validated replies (`feed:send`), never raw terminal input.
  isPipe(id: string): boolean;
  // The last conversation of the sandbox's agent, to resume it.
  conversationOf(sandboxName: string): string | undefined;
}

// Lines of a session opened but not adopted yet: its output may arrive before `adopt`. A few are enough.
const MAX_EARLY_LINES = 1000;

export function registerFeedIpc(deps: { terminal: TerminalProvider; protocols: readonly AgentProtocol[]; live: readonly LiveTerminal[] }): FeedRegistry {
  const sessions = new Map<string, FeedSession>();
  const early = new Map<string, { stream: LineStream; line: string }[]>();
  const conversations = new Map<string, string>();
  const protocolOf = (agent: string): AgentProtocol | undefined => deps.protocols.find((one) => one.agent === agent);
  const broadcast = (channel: string, ...args: unknown[]): void =>
    BrowserWindow.getAllWindows().forEach((window) => window.webContents.send(channel, ...args));

  const decode = (session: FeedSession, codec: AgentCodec, stream: LineStream, line: string): FeedEvent[] => {
    const events = codec.decode(stream, line);
    const conversation = codec.conversationId();
    if (conversation) conversations.set(session.sandboxName, conversation);
    return events;
  };
  const emit = (id: string, events: FeedEvent[]): void => {
    if (events.length > 0) broadcast('feed:events', id, events);
  };

  // Sessions left by an earlier launch: their codec is rebuilt from their history on attach.
  for (const { id, kind, meta } of deps.live) {
    const { agent, sandboxName, projectPath, resumeId } = meta;
    if (kind !== 'pipe' || !agent || !sandboxName || !projectPath) continue;
    sessions.set(id, { agent, sandboxName, projectPath, ...(resumeId ? { resumeId } : {}), queued: [] });
  }

  deps.terminal.onLine((id, stream, line) => {
    const session = sessions.get(id);
    if (!session) {
      const lines = early.get(id) ?? [];
      if (lines.length < MAX_EARLY_LINES) early.set(id, [...lines, { stream, line }]);
      return;
    }
    if (!session.codec) return void session.queued.push({ stream, line });
    emit(id, decode(session, session.codec, stream, line));
  });

  deps.terminal.onExit((id, exitCode) => {
    early.delete(id);
    if (sessions.delete(id)) broadcast('feed:exit', id, exitCode);
  });

  ipcMain.handle('feed:attach', async (_event, id: unknown): Promise<AttachFeedResult> => {
    const session = typeof id === 'string' ? sessions.get(id) : undefined;
    const protocol = session && protocolOf(session.agent);
    if (!session || !protocol || typeof id !== 'string') return { ok: false, message: 'Invalid request.' };
    const previous = session.codec;
    session.codec = undefined;
    session.queued = [];
    try {
      const attached = await deps.terminal.attach(id);
      if (attached.kind !== 'history') throw new Error('That session has no feed.');
      // A fresh codec through every line in order: its state (open requests, conversation) is the session's.
      const codec = protocol.open({ cwd: session.projectPath, ...(session.resumeId ? { resumeId: session.resumeId } : {}) });
      const lines = [...attached.entries, ...session.queued];
      const events = lines.flatMap(({ stream, line }) => decode(session, codec, stream, line));
      session.codec = codec;
      session.queued = [];
      return { ok: true, events, truncated: attached.truncated };
    } catch (error) {
      session.codec = previous;
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle('feed:send', (_event, id: unknown, raw: unknown): ActionResult => {
    const session = typeof id === 'string' ? sessions.get(id) : undefined;
    const reply = parseReply(raw);
    if (!session || typeof id !== 'string' || !reply) return { ok: false, message: 'Invalid request.' };
    const { codec } = session;
    if (!codec) return { ok: false, message: 'That session is not attached.' };
    let lines: string[];
    try {
      lines = codec.encode(reply);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
    const events = lines.flatMap((line) => {
      deps.terminal.write(id, line);
      return decode(session, codec, 'in', line);
    });
    emit(id, events);
    return { ok: true };
  });

  return {
    adopt(id, { agent, sandboxName, projectPath, resumeId }, codec, events) {
      const session: FeedSession = { agent, sandboxName, projectPath, ...(resumeId ? { resumeId } : {}), codec, queued: [] };
      sessions.set(id, session);
      const lines = early.get(id) ?? [];
      early.delete(id);
      emit(id, [...events, ...lines.flatMap(({ stream, line }) => decode(session, codec, stream, line))]);
    },
    isPipe: (id) => sessions.has(id),
    conversationOf: (sandboxName) => conversations.get(sandboxName),
  };
}
