import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openConnection } from './host-client';
import { NodePtyTerminal } from './node-pty-terminal';
import { createLineDecoder, encodeMessage } from '../../../contracts/framing';
import type { HostMessage } from '../../../contracts/pty-messages';
import { hostPaths } from '../../../pty-host/paths';
import { startHostServer, type HostServer } from '../../../pty-host/server';
import { PINNED_ENTRIES } from '../../../pty-host/transcript';

const dirs: string[] = [];
const servers: HostServer[] = [];
afterEach(() => {
  servers.splice(0).forEach((server) => server.shutdown());
  dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

async function start(idleExitMs = 30_000, protocol?: number) {
  // Short directory: Unix socket paths are limited to ~100 characters.
  const dir = mkdtempSync(join(tmpdir(), 'sh-'));
  dirs.push(dir);
  const paths = hostPaths(dir);
  const closed = { value: false };
  const server = await startHostServer({ paths, idleExitMs, protocol, onClosed: () => (closed.value = true) });
  if (!server) throw new Error('server did not start');
  servers.push(server);
  return { paths, server, closed };
}

async function waitFor<T>(find: () => T | undefined, timeoutMs = 5000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = find();
    if (found !== undefined) return found;
    if (Date.now() > deadline) throw new Error('Timed out');
    await new Promise((wake) => setTimeout(wake, 20));
  }
}

async function client(paths: ReturnType<typeof hostPaths>) {
  const connection = await openConnection(paths);
  if (!connection) throw new Error('no connection');
  const messages: HostMessage[] = [];
  connection.onMessage((message) => messages.push(message));
  return { connection, messages };
}

const SCRIPT = 'console.log("hello"); setInterval(() => undefined, 1000)';
// Full environment: on Windows a child without SystemRoot and friends does not start.
const clientEnv = () => Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
const open = (id: string, extra = {}) => ({ type: 'open' as const, id, command: 'node', args: ['-e', SCRIPT], cwd: tmpdir(), cols: 80, rows: 24, ...extra });

describe('pty-host server', () => {
  it('drives a session end to end over the socket', async () => {
    const { paths } = await start();
    const { connection, messages } = await client(paths);

    connection.send(open('a'));
    await waitFor(() => messages.find((m) => m.type === 'data' && m.data.includes('hello')));
    connection.send({ type: 'close', id: 'a' });

    await waitFor(() => messages.find((m) => m.type === 'exit' && m.id === 'a'));
    expect(messages[0]).toEqual({ type: 'opened', id: 'a' });
  });

  it('refuses a wrong token and runs nothing', async () => {
    const { paths } = await start();
    const socket = connect(paths.socket);
    socket.setEncoding('utf8');
    const received: unknown[] = [];
    socket.on('data', createLineDecoder((message) => received.push(message)));
    socket.on('connect', () => socket.write(encodeMessage({ type: 'hello', token: 'nope', protocol: 1 }) + encodeMessage(open('a'))));

    await waitFor(() => received[0]);
    expect(received).toEqual([{ type: 'hello-refused' }]);
  });

  it('keeps a session running after its client disconnects', async () => {
    const { paths } = await start();
    const first = await client(paths);
    first.connection.send(open('a'));
    await waitFor(() => first.messages.find((m) => m.type === 'opened'));
    first.connection.close();
    await new Promise((wake) => setTimeout(wake, 100));

    const second = await client(paths);
    second.connection.send({ type: 'close', id: 'a' });

    await waitFor(() => second.messages.find((m) => m.type === 'exit' && m.id === 'a'));
  });

  it('uses the environment of the client', async () => {
    const { paths } = await start();
    const { connection, messages } = await client(paths);

    connection.send(open('a', { args: ['-e', 'console.log("env:" + process.env.SANDY_TEST_VALUE); process.exit(0)'], env: { ...clientEnv(), SANDY_TEST_VALUE: 'from-client' } }));

    await waitFor(() => messages.find((m) => m.type === 'data' && m.data.includes('env:from-client')));
  });

  it('exits on its own when it holds no session and no client', async () => {
    const { paths, closed } = await start(150);

    await waitFor(() => (closed.value ? true : undefined));
    expect(existsSync(paths.token)).toBe(false);
  });

  it('does not exit while a client is connected', async () => {
    const { paths, closed } = await start(100);
    await client(paths);

    await new Promise((wake) => setTimeout(wake, 400));

    expect(closed.value).toBe(false);
  });

  it('kills sessions and removes its files on shutdown', async () => {
    const { paths, server, closed } = await start();
    const { connection, messages } = await client(paths);
    connection.send(open('a'));
    await waitFor(() => messages.find((m) => m.type === 'opened'));

    server.shutdown();

    expect(closed.value).toBe(true);
    expect(existsSync(paths.token)).toBe(false);
    if (process.platform !== 'win32') expect(existsSync(paths.socket)).toBe(false);
  });

  it('replaces the stale socket of a dead host', async () => {
    const first = await start();
    // Simulates a crash: the socket file stays, nothing listens.
    first.server.shutdown();
    const dir = first.paths.dir;
    const again = await startHostServer({ paths: hostPaths(dir), onClosed: () => undefined });
    expect(again).toBeDefined();
    again?.shutdown();
  });

  it('leaves a live host alone', async () => {
    const { paths } = await start();

    expect(await startHostServer({ paths, onClosed: () => undefined })).toBeUndefined();
  });

  it('lists live sessions with their metadata', async () => {
    const { paths } = await start();
    const first = await client(paths);
    first.connection.send(open('a', { meta: { sandboxName: 'claude-app', agent: 'claude' } }));
    await waitFor(() => first.messages.find((m) => m.type === 'opened'));
    first.connection.close();

    const second = await client(paths);
    second.connection.send({ type: 'list' });

    const reply = await waitFor(() => second.messages.find((m) => m.type === 'sessions'));
    expect(reply).toMatchObject({ sessions: [{ id: 'a', meta: { sandboxName: 'claude-app', agent: 'claude' } }] });
  });

  it('drops a session from the list once it has exited', async () => {
    const { paths } = await start();
    const { connection, messages } = await client(paths);
    connection.send(open('a', { args: ['-e', 'process.exit(0)'] }));
    await waitFor(() => messages.find((m) => m.type === 'exit'));

    connection.send({ type: 'list' });

    expect(await waitFor(() => messages.find((m) => m.type === 'sessions'))).toEqual({ type: 'sessions', sessions: [] });
  });

  it('sends the screen on attach, then the live data, in that order', async () => {
    const { paths } = await start();
    const first = await client(paths);
    first.connection.send(open('a', { args: ['-e', 'console.log("before"); process.stdin.on("data", (d) => console.log("echo:" + d.toString().trim()))'] }));
    await waitFor(() => first.messages.find((m) => m.type === 'data' && m.data.includes('before')));
    first.connection.close();

    const second = await client(paths);
    second.connection.send({ type: 'attach', id: 'a' });
    second.connection.send({ type: 'write', id: 'a', data: 'ping\r' });

    await waitFor(() => second.messages.find((m) => m.type === 'data' && m.data.includes('echo:ping')));
    const kinds = second.messages.map((m) => m.type);
    expect(kinds.indexOf('snapshot')).toBeGreaterThanOrEqual(0);
    expect(kinds.indexOf('snapshot')).toBeLessThan(kinds.indexOf('data'));
    const snapshot = second.messages.find((m) => m.type === 'snapshot');
    expect(snapshot).toMatchObject({ id: 'a', cols: 80, rows: 24 });
    expect(snapshot?.type === 'snapshot' && snapshot.data).toContain('before');
    expect(snapshot?.type === 'snapshot' && snapshot.data).not.toContain('echo:ping');
  });

  it('refuses to attach an unknown session', async () => {
    const { paths } = await start();
    const { connection, messages } = await client(paths);

    connection.send({ type: 'attach', id: 'nope' });

    expect(await waitFor(() => messages.find((m) => m.type === 'attach-failed'))).toEqual({ type: 'attach-failed', id: 'nope' });
  });

  describe('pipe sessions', () => {
    const ECHO = 'require("readline").createInterface({ input: process.stdin }).on("line", (l) => console.log("echo:" + l))';
    const pipe = (id: string, script = ECHO) => open(id, { kind: 'pipe', args: ['-e', script] });

    it('sends the history on attach, then the live lines, in that order', async () => {
      const { paths } = await start();
      const first = await client(paths);
      first.connection.send(pipe('a'));
      await waitFor(() => first.messages.find((m) => m.type === 'opened'));
      first.connection.send({ type: 'write', id: 'a', data: 'before' });
      await waitFor(() => first.messages.find((m) => m.type === 'line' && m.line === 'echo:before'));
      first.connection.close();

      const second = await client(paths);
      second.connection.send({ type: 'list' });
      second.connection.send({ type: 'attach', id: 'a' });
      second.connection.send({ type: 'write', id: 'a', data: 'after' });

      await waitFor(() => second.messages.find((m) => m.type === 'line' && m.line === 'echo:after'));
      expect(second.messages.find((m) => m.type === 'sessions')).toMatchObject({ sessions: [{ id: 'a', kind: 'pipe' }] });
      const kinds = second.messages.map((m) => m.type);
      expect(kinds).not.toContain('snapshot');
      expect(kinds.indexOf('history')).toBeLessThan(kinds.indexOf('line'));
      expect(second.messages.find((m) => m.type === 'history')).toEqual({
        type: 'history',
        id: 'a',
        truncated: false,
        more: false,
        entries: [
          { stream: 'in', line: 'before' },
          { stream: 'out', line: 'echo:before' },
        ],
      });
    });

    it('replays a truncated history, most recent lines first kept', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'sh-'));
      dirs.push(dir);
      const paths = hostPaths(dir);
      // 1 byte per pinned line, then room for 2 of the 6-byte lines.
      const server = await startHostServer({ paths, transcriptBytes: PINNED_ENTRIES + 12, onClosed: () => undefined });
      if (!server) throw new Error('server did not start');
      servers.push(server);
      const { connection, messages } = await client(paths);
      const script = `for (let i = 0; i < ${PINNED_ENTRIES}; i++) console.log("h"); console.log("aaaaaa"); console.log("bbbbbb"); console.log("cccccc"); setInterval(() => undefined, 1000)`;
      connection.send(pipe('a', script));
      await waitFor(() => messages.find((m) => m.type === 'line' && m.line === 'cccccc'));

      connection.send({ type: 'attach', id: 'a' });

      const head = Array.from({ length: PINNED_ENTRIES }, () => ({ stream: 'out', line: 'h' }));
      expect(await waitFor(() => messages.find((m) => m.type === 'history'))).toMatchObject({
        truncated: true,
        entries: [...head, { stream: 'out', line: 'bbbbbb' }, { stream: 'out', line: 'cccccc' }],
      });
    });

    it('is relayed by the app: lines once bound, history in parts joined', async () => {
      const { paths } = await start();
      const big = 3 * 1024 * 1024;
      const direct = await client(paths);
      direct.connection.send(pipe('a', `for (const c of "xyz") console.log(c.repeat(${big})); setInterval(() => console.log("tick"), 40)`));
      await waitFor(() => direct.messages.find((m) => m.type === 'line' && m.line === 'tick'));
      const terminal = new NodePtyTerminal('unused', paths);
      const seen: string[] = [];
      terminal.onLine((_id, stream, line) => seen.push(`${stream}:${line}`));
      await terminal.inspectHost();
      expect(await terminal.list()).toMatchObject([{ id: 'a', kind: 'pipe' }]);

      await new Promise((wake) => setTimeout(wake, 150));
      expect(seen).toEqual([]);

      const attached = await terminal.attach('a');
      expect(attached.kind).toBe('history');
      if (attached.kind !== 'history') return;
      expect(attached.truncated).toBe(false);
      expect(attached.entries.slice(0, 3).map((entry) => [entry.line[0], entry.line.length])).toEqual([['x', big], ['y', big], ['z', big]]);
      await waitFor(() => (seen.includes('out:tick') ? true : undefined));
      terminal.disconnect();
    }, 20000);
  });

  describe('as seen by the app', () => {
    it('finds no host when none runs', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'sh-'));
      dirs.push(dir);

      expect(await new NodePtyTerminal('unused', hostPaths(dir)).inspectHost()).toBe('none');
    });

    it('reconnects to a host of the same version and lists its sessions', async () => {
      const { paths } = await start();
      const first = await client(paths);
      first.connection.send(open('a', { meta: { agent: 'claude' } }));
      await waitFor(() => first.messages.find((m) => m.type === 'opened'));
      first.connection.close();

      const terminal = new NodePtyTerminal('unused', paths);

      expect(await terminal.inspectHost()).toBe('compatible');
      expect(await terminal.list()).toMatchObject([{ id: 'a', meta: { agent: 'claude' } }]);
      expect(terminal.runningCount()).toBe(1);
      terminal.disconnect();
    });

    it('reports a host of another version, never drives it, and stops it on request', async () => {
      const { paths, closed } = await start(30_000, 999);
      const terminal = new NodePtyTerminal('unused', paths);

      expect(await terminal.inspectHost()).toBe('foreign');
      expect(await terminal.list()).toEqual([]);
      await terminal.stopForeignHost();

      expect(closed.value).toBe(true);
    });

    it('sees a host of the previous protocol as foreign', async () => {
      const { paths } = await start(30_000, 1);

      expect(await new NodePtyTerminal('unused', paths).inspectHost()).toBe('foreign');
    });

    it('keeps the host and its sessions when the app only disconnects', async () => {
      const { paths, closed } = await start();
      const terminal = new NodePtyTerminal('unused', paths);
      await terminal.inspectHost();
      await expect(terminal.attach('missing')).rejects.toThrow('ended');
      const direct = await client(paths);
      direct.connection.send(open('a'));
      await waitFor(() => direct.messages.find((m) => m.type === 'opened'));

      terminal.disconnect();
      await new Promise((wake) => setTimeout(wake, 100));

      expect(closed.value).toBe(false);
      direct.connection.send({ type: 'list' });
      expect(await waitFor(() => direct.messages.find((m) => m.type === 'sessions'))).toMatchObject({ sessions: [{ id: 'a' }] });
    });

    it('stops the host with every session on dispose', async () => {
      const { paths, closed } = await start();
      const terminal = new NodePtyTerminal('unused', paths);
      await terminal.inspectHost();

      terminal.dispose();

      await waitFor(() => (closed.value ? true : undefined));
    });

    it('has stopped the host and its sessions once stopHost resolves', async () => {
      const { paths, closed } = await start();
      const direct = await client(paths);
      direct.connection.send(open('a'));
      await waitFor(() => direct.messages.find((m) => m.type === 'opened'));
      const terminal = new NodePtyTerminal('unused', paths);
      await terminal.inspectHost();
      await terminal.list();
      expect(terminal.runningCount()).toBe(1);

      await terminal.stopHost();

      expect(closed.value).toBe(true);
      expect(terminal.runningCount()).toBe(0);
    });

    it('forwards the output of a listed session only once it is attached', async () => {
      const { paths } = await start();
      const direct = await client(paths);
      direct.connection.send(open('a', { args: ['-e', 'setInterval(() => console.log("tick"), 40)'] }));
      await waitFor(() => direct.messages.find((m) => m.type === 'data'));
      const terminal = new NodePtyTerminal('unused', paths);
      const seen: string[] = [];
      terminal.onData((_id, data) => seen.push(data));
      await terminal.inspectHost();
      await terminal.list();

      await new Promise((wake) => setTimeout(wake, 250));
      expect(seen).toEqual([]);

      const [first, second] = await Promise.all([terminal.attach('a'), terminal.attach('a')]);
      expect(first).toEqual(second);
      await waitFor(() => (seen.length > 0 ? true : undefined));
      terminal.disconnect();
    });
  });
});
