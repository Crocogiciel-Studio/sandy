import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import type { PtyEvent, PtyRequest } from '../contracts/pty-messages';
import { createPtyHost } from './host';
import { PINNED_ENTRIES } from './transcript';

function startHost(transcriptBytes?: number) {
  const events: PtyEvent[] = [];
  const waiters: Array<() => void> = [];
  const handle = createPtyHost(
    (event) => {
      events.push(event);
      waiters.splice(0).forEach((wake) => wake());
    },
    { transcriptBytes },
  );
  const output = () =>
    events.flatMap((event) => (event.type === 'data' ? [event.data] : [])).join('');
  async function waitFor<T>(find: () => T | undefined, timeoutMs = 5000): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = find();
      if (found !== undefined) return found;
      if (Date.now() > deadline) throw new Error(`Timed out; output so far: ${JSON.stringify(output())}`);
      await new Promise<void>((wake) => {
        waiters.push(wake);
        setTimeout(wake, 50);
      });
    }
  }
  const open = (id: string, script: string, size = { cols: 80, rows: 24 }): void =>
    handle({ type: 'open', id, command: 'node', args: ['-e', script], cwd: tmpdir(), ...size });
  const openPipe = (id: string, script: string): void =>
    handle({ type: 'open', id, kind: 'pipe', command: 'node', args: ['-e', script], cwd: tmpdir(), cols: 80, rows: 24 });
  const lines = (id: string, stream: 'out' | 'err' = 'out') =>
    events.flatMap((event) => (event.type === 'line' && event.id === id && event.stream === stream ? [event.line] : []));
  const send = (request: PtyRequest): void => handle(request);
  const exitCode = (id: string) =>
    waitFor(() => events.find((event) => event.type === 'exit' && event.id === id)).then((event) =>
      event.type === 'exit' ? event.exitCode : undefined,
    );
  return { handle, events, output, waitFor, open, openPipe, lines, send, exitCode };
}

describe('pty-host', () => {
  it('streams the command output', async () => {
    const host = startHost();
    host.open('a', 'console.log("hello from pty")');

    expect(await host.exitCode('a')).toBe(0);
    expect(host.events[0]).toEqual({ type: 'opened', id: 'a' });
    expect(host.output()).toContain('hello from pty');
  });

  it('forwards input to the command and echoes it back', async () => {
    const host = startHost();
    host.open('a', 'process.stdin.on("data", (d) => { console.log("got:" + d.toString().trim()); process.exit(0); })');
    await host.waitFor(() => host.events.find((event) => event.type === 'opened'));

    host.send({ type: 'write', id: 'a', data: 'ping\r' });

    expect(await host.exitCode('a')).toBe(0);
    expect(host.output()).toContain('got:ping');
  });

  it('resizes the pty', async () => {
    const host = startHost();
    // Poll the size instead of waiting for a resize event: Windows ConPTY does not reliably emit it.
    host.open('a', 'setInterval(() => console.log("size:" + process.stdout.columns + "x" + process.stdout.rows), 100)');
    await host.waitFor(() => (host.output().includes('size:80x24') ? true : undefined));

    host.send({ type: 'resize', id: 'a', cols: 120, rows: 40 });

    // ConPTY applies the resize (it emits the xterm resize sequence) but Node keeps reporting the initial size.
    const resized = process.platform === 'win32' ? '\u001b[8;40;120t' : 'size:120x40';
    await host.waitFor(() => (host.output().includes(resized) ? true : undefined), 10000);
    host.send({ type: 'close', id: 'a' });
    await host.exitCode('a');
  }, 20000);

  it('reports a non-zero exit code', async () => {
    const host = startHost();
    host.open('a', 'process.exit(3)');

    expect(await host.exitCode('a')).toBe(3);
  });

  it('reports a missing command without crashing', async () => {
    const host = startHost();
    host.send({ type: 'open', id: 'a', command: 'sandy-no-such-command', args: [], cwd: tmpdir(), cols: 80, rows: 24 });

    expect(host.events).toEqual([
      { type: 'open-failed', id: 'a', reason: 'command-not-found', message: 'Command not found: sandy-no-such-command' },
    ]);

    host.open('b', 'process.exit(0)');
    expect(await host.exitCode('b')).toBe(0);
  });

  describe('pipe sessions', () => {
    // Echoes stdin to stdout line by line, with CRLF endings to check they are stripped.
    const ECHO = 'require("readline").createInterface({ input: process.stdin }).on("line", (l) => process.stdout.write("echo:" + l + "\\r\\n"))';

    it('exchanges whole lines in order', async () => {
      const host = startHost();
      host.openPipe('a', ECHO);
      await host.waitFor(() => host.events.find((event) => event.type === 'opened'));

      host.send({ type: 'write', id: 'a', data: 'one' });
      host.send({ type: 'write', id: 'a', data: 'two' });

      await host.waitFor(() => (host.lines('a').length === 2 ? true : undefined));
      expect(host.lines('a')).toEqual(['echo:one', 'echo:two']);
      expect(host.handle.list()).toMatchObject([{ id: 'a', kind: 'pipe' }]);
      host.send({ type: 'close', id: 'a' });
      await host.exitCode('a');
    });

    it('replays both directions, marked by stream', async () => {
      const host = startHost();
      host.openPipe('a', ECHO);
      await host.waitFor(() => host.events.find((event) => event.type === 'opened'));
      host.send({ type: 'write', id: 'a', data: 'ping' });
      await host.waitFor(() => (host.lines('a').length === 1 ? true : undefined));

      expect(await host.handle.replay('a')).toEqual({
        kind: 'pipe',
        truncated: false,
        entries: [
          { stream: 'in', line: 'ping' },
          { stream: 'out', line: 'echo:ping' },
        ],
      });
      host.send({ type: 'close', id: 'a' });
      await host.exitCode('a');
    });

    it('keeps a line longer than 64 KB whole', async () => {
      const host = startHost();
      host.openPipe('a', 'process.stdout.write("x".repeat(200000) + "\\n")');

      await host.exitCode('a');
      expect(host.lines('a')).toEqual(['x'.repeat(200000)]);
    });

    it('drops the oldest lines after the pinned head past its byte bound and says so', async () => {
      const count = PINNED_ENTRIES + 6;
      // 3 bytes per line: the head, then the 3 most recent lines.
      const host = startHost(PINNED_ENTRIES * 3 + 9);
      host.openPipe('a', `for (let i = 0; i < ${count}; i++) console.log("l" + String(i).padStart(2, "0")); setInterval(() => undefined, 1000)`);
      await host.waitFor(() => (host.lines('a').length === count ? true : undefined));

      const line = (index: number) => ({ stream: 'out', line: `l${String(index).padStart(2, '0')}` });
      expect(await host.handle.replay('a')).toEqual({
        kind: 'pipe',
        truncated: true,
        entries: [...Array.from({ length: PINNED_ENTRIES }, (_, index) => line(index)), line(count - 3), line(count - 2), line(count - 1)],
      });
      host.send({ type: 'write', id: 'a', data: 'still alive' });
      expect(host.handle.count()).toBe(1);
      host.send({ type: 'close', id: 'a' });
      await host.exitCode('a');
    });

    it('keeps stderr as lines and reports the exit code', async () => {
      const host = startHost();
      host.openPipe('a', 'process.stderr.write("boom\\npartial"); process.exitCode = 1');

      expect(await host.exitCode('a')).toBe(1);
      expect(host.lines('a', 'err')).toEqual(['boom', 'partial']);
      expect(host.events.filter((event) => event.type === 'exit')).toHaveLength(1);
    });

    it('reports a missing command', () => {
      const host = startHost();
      host.send({ type: 'open', id: 'a', kind: 'pipe', command: 'sandy-no-such-command', args: [], cwd: tmpdir(), cols: 80, rows: 24 });

      expect(host.events).toEqual([
        { type: 'open-failed', id: 'a', reason: 'command-not-found', message: 'Command not found: sandy-no-such-command' },
      ]);
    });
  });
});
