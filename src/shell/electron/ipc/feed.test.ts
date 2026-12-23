import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentProtocol } from '../../../core/ports/agent-protocol';
import type { LiveTerminal, TerminalProvider, TranscriptEntry } from '../../../core/ports/terminal-provider';

type Handler = (event: unknown, ...args: unknown[]) => unknown;
const handlers = new Map<string, Handler>();
const sent: unknown[][] = [];

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: Handler) => handlers.set(channel, handler),
    on: (channel: string, handler: Handler) => handlers.set(channel, handler),
  },
  BrowserWindow: { getAllWindows: () => [{ webContents: { send: (...args: unknown[]) => sent.push(args) } }] },
}));

const { registerFeedIpc } = await import('./feed');
const { registerTerminalIpc } = await import('./terminal');

// Requests are `ask:<id>` lines; a permission reply is `ok:<id>`, which resolves the request when decoded as `in`.
const protocol: AgentProtocol = {
  agent: 'claude',
  open: () => {
    const open = new Set<string>();
    let conversation: string | undefined;
    return {
      args: () => ['claude'],
      initialLines: () => [],
      decode: (stream, line) => {
        if (line.startsWith('init:')) conversation = line.slice(5);
        if (stream === 'out' && line.startsWith('ask:')) {
          open.add(line.slice(4));
          return [{ type: 'permission-request', requestId: line.slice(4), tool: 'Bash', summary: 'ls' }];
        }
        if (stream === 'in' && line.startsWith('ok:') && open.delete(line.slice(3))) return [{ type: 'request-resolved', requestId: line.slice(3), outcome: 'allowed' }];
        return [];
      },
      encode: (reply) => {
        if (reply.type === 'message') return [`say:${reply.text}`];
        if (!open.has(reply.requestId)) throw new Error(`No open permission request ${reply.requestId}`);
        return [`ok:${reply.requestId}`];
      },
      conversationId: () => conversation,
    };
  },
};

function setup(history: TranscriptEntry[] = [], live: LiveTerminal[] = []) {
  handlers.clear();
  sent.length = 0;
  const written: string[] = [];
  let line: (id: string, stream: 'out' | 'err', line: string) => void = () => {};
  const terminal: TerminalProvider = {
    open: async () => 'x',
    write: (id, data) => written.push(`${id}:${data}`),
    resize: () => {},
    close: () => {},
    list: async () => live,
    attach: async () => ({ kind: 'history', entries: history, truncated: false }),
    onData: () => () => {},
    onLine: (listener) => ((line = listener), () => {}),
    onExit: () => () => {},
  };
  const feed = registerFeedIpc({ terminal, protocols: [protocol], live });
  registerTerminalIpc(terminal, feed.isPipe);
  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args);
  return { feed, written, call, emit: (id: string, text: string) => line(id, 'out', text) };
}

const session = { agent: 'claude', sandboxName: 'claude-app', projectPath: '/work/app' };

describe('feed IPC', () => {
  beforeEach(() => vi.clearAllMocks());

  it('decodes live lines and the replies it writes', () => {
    const { feed, written, call, emit } = setup();
    feed.adopt('p1', session, protocol.open({ cwd: '/work/app' }), []);

    emit('p1', 'ask:r1');
    expect(call('feed:send', 'p1', { type: 'permission', requestId: 'r1', allow: true })).toEqual({ ok: true });

    expect(written).toEqual(['p1:ok:r1']);
    expect(sent).toEqual([
      ['feed:events', 'p1', [{ type: 'permission-request', requestId: 'r1', tool: 'Bash', summary: 'ls' }]],
      ['feed:events', 'p1', [{ type: 'request-resolved', requestId: 'r1', outcome: 'allowed' }]],
    ]);
  });

  it.each([
    ['a malformed reply', { type: 'permission', requestId: 'r1', allow: 'yes' }],
    ['a reply to no open request', { type: 'permission', requestId: 'r9', allow: true }],
  ])('refuses %s without writing', (_case, reply) => {
    const { feed, written, call } = setup();
    feed.adopt('p1', session, protocol.open({ cwd: '/work/app' }), []);

    expect(call('feed:send', 'p1', reply)).toMatchObject({ ok: false });
    expect(written).toEqual([]);
  });

  it('keeps the lines that arrive before the session is adopted', () => {
    const { feed, emit } = setup();
    emit('p1', 'ask:r1');
    feed.adopt('p1', session, protocol.open({ cwd: '/work/app' }), []);

    expect(sent).toEqual([['feed:events', 'p1', [{ type: 'permission-request', requestId: 'r1', tool: 'Bash', summary: 'ls' }]]]);
  });

  it('rebuilds a session left by an earlier launch from its history, conversation included', async () => {
    const history: TranscriptEntry[] = [
      { stream: 'out', line: 'init:conv-1' },
      { stream: 'out', line: 'ask:r1' },
      { stream: 'in', line: 'ok:r1' },
      { stream: 'out', line: 'ask:r2' },
    ];
    const live: LiveTerminal[] = [{ id: 'p1', kind: 'pipe', startedAt: 0, meta: { ...session, view: 'formatted' } }];
    const { feed, call, written } = setup(history, live);

    expect(feed.conversationOf('claude-app')).toBeUndefined();
    const attached = (await call('feed:attach', 'p1')) as { ok: true; events: unknown[] };

    expect(attached.events).toEqual([
      { type: 'permission-request', requestId: 'r1', tool: 'Bash', summary: 'ls' },
      { type: 'request-resolved', requestId: 'r1', outcome: 'allowed' },
      { type: 'permission-request', requestId: 'r2', tool: 'Bash', summary: 'ls' },
    ]);
    expect(feed.conversationOf('claude-app')).toBe('conv-1');
    // Only r2 is still open.
    expect(call('feed:send', 'p1', { type: 'permission', requestId: 'r1', allow: true })).toMatchObject({ ok: false });
    expect(call('feed:send', 'p1', { type: 'permission', requestId: 'r2', allow: true })).toEqual({ ok: true });
    expect(written).toEqual(['p1:ok:r2']);
  });

  it('keeps raw terminal input and the screen away from pipe sessions', async () => {
    const live: LiveTerminal[] = [{ id: 'p1', kind: 'pipe', startedAt: 0, meta: session }];
    const { written, call } = setup([], live);

    call('terminal:write', 'p1', 'rm -rf /\r');
    call('terminal:write', 't1', 'ls\r');

    expect(written).toEqual(['t1:ls\r']);
    expect(await call('terminal:attach', 'p1')).toMatchObject({ ok: false });
  });
});
