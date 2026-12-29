import { spawn as spawnProcess, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { constants as osConstants } from 'node:os';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { spawn, type IPty } from 'node-pty';
import type { PtyEvent, PtyRequest, SessionInfo } from '../contracts/pty-messages';
import { createScreen, type Screen, type ScreenSnapshot } from './screen';
import { searchDirs } from './search-dirs';
import { createTranscript, type History, type Transcript } from './transcript';

const FLUSH_DELAY_MS = 8;

interface Common {
  meta: Record<string, string>;
  startedAt: number;
}

interface PtySession extends Common {
  kind: 'pty';
  pty: IPty;
  screen: Screen;
  buffer: string;
  timer?: NodeJS.Timeout;
}

interface PipeSession extends Common {
  kind: 'pipe';
  child: ChildProcessWithoutNullStreams;
  transcript: Transcript;
}

type Session = PtySession | PipeSession;

export type Replay = ({ kind: 'pty' } & ScreenSnapshot) | ({ kind: 'pipe' } & History);

export interface PtyHost {
  (request: PtyRequest): void;
  count(): number;
  list(): SessionInfo[];
  // What a client attaching now must be shown first; a pipe history covers exactly the lines sent before the call.
  replay(id: string): Promise<Replay | undefined>;
  killAll(): void;
}

interface Options {
  // Only tests pass a smaller bound.
  transcriptBytes?: number;
}

export function createPtyHost(send: (event: PtyEvent) => void, { transcriptBytes }: Options = {}): PtyHost {
  const sessions = new Map<string, Session>();

  function flush(id: string, session: PtySession): void {
    clearTimeout(session.timer);
    session.timer = undefined;
    if (session.buffer) {
      session.screen.write(session.buffer);
      send({ type: 'data', id, data: session.buffer });
    }
    session.buffer = '';
  }

  function open(request: Extract<PtyRequest, { type: 'open' }>): void {
    const { id, command, args, cwd, cols, rows } = request;
    // The client's environment, not the host's: the host outlives the app and would keep a stale PATH.
    const env = request.env ?? process.env;
    const file = findExecutable(command, cwd, env);
    if (!file) {
      send({ type: 'open-failed', id, reason: 'command-not-found', message: `Command not found: ${command}` });
      return;
    }
    // The child (sbx) runs helpers such as docker-credential-desktop from PATH: give it the same dirs we searched.
    const pathKey = Object.keys(env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
    const childEnv = { ...env, [pathKey]: searchDirs(env).join(delimiter) };
    const common = { meta: request.meta ?? {}, startedAt: Date.now() };
    if (request.kind === 'pipe') return openPipe(id, file, args, cwd, childEnv, common);
    let pty: IPty;
    try {
      pty = spawn(file, args, { name: 'xterm-256color', cwd, cols, rows, env: { ...childEnv, TERM: 'xterm-256color', COLORTERM: 'truecolor' } });
    } catch (error) {
      send({ type: 'open-failed', id, reason: 'spawn-error', message: String(error) });
      return;
    }
    const session: PtySession = { kind: 'pty', pty, buffer: '', screen: createScreen(cols, rows), ...common };
    sessions.set(id, session);
    send({ type: 'opened', id });
    pty.onData((data) => {
      session.buffer += data;
      session.timer ??= setTimeout(() => flush(id, session), FLUSH_DELAY_MS);
    });
    pty.onExit(({ exitCode }) => {
      flush(id, session);
      sessions.delete(id);
      session.screen.dispose();
      send({ type: 'exit', id, exitCode });
    });
  }

  // No PTY: a terminal cuts long lines in canonical mode and echoes the input, which would corrupt NDJSON.
  function openPipe(id: string, file: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, common: Common): void {
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawnProcess(file, args, { cwd, env, stdio: 'pipe', windowsHide: true });
    } catch (error) {
      send({ type: 'open-failed', id, reason: 'spawn-error', message: String(error) });
      return;
    }
    const session: PipeSession = { kind: 'pipe', child, transcript: createTranscript(transcriptBytes), ...common };
    const readLines = (stream: 'out' | 'err') =>
      createLineSplitter((line) => {
        session.transcript.add({ stream, line });
        send({ type: 'line', id, stream, line });
      });
    const out = readLines('out');
    const err = readLines('err');
    child.stdout.setEncoding('utf8').on('data', out.push).on('end', out.end);
    child.stderr.setEncoding('utf8').on('data', err.push).on('end', err.end);
    // Writing to a child that just exited fails with EPIPE: the exit event reports the end.
    child.stdin.on('error', () => undefined);
    child.once('spawn', () => {
      sessions.set(id, session);
      send({ type: 'opened', id });
    });
    child.once('error', (error) => {
      if (!sessions.has(id)) send({ type: 'open-failed', id, reason: 'spawn-error', message: String(error) });
    });
    // `close`, not `exit`: it waits for stdout and stderr to end, so no line arrives after the exit.
    child.once('close', (code, signal) => {
      if (!sessions.delete(id)) return;
      send({ type: 'exit', id, exitCode: code ?? 128 + (signal ? osConstants.signals[signal] : 0) });
    });
  }

  const handle = (request: PtyRequest): void => {
    if (request.type === 'open') return open(request);
    const session = sessions.get(request.id);
    if (!session) return;
    if (session.kind === 'pipe') {
      if (request.type === 'write') {
        session.transcript.add({ stream: 'in', line: request.data });
        session.child.stdin.write(`${request.data}\n`);
      } else if (request.type === 'close') session.child.kill();
      return;
    }
    if (request.type === 'write') session.pty.write(request.data);
    else if (request.type === 'resize') {
      session.pty.resize(request.cols, request.rows);
      session.screen.resize(request.cols, request.rows);
    }
    else session.pty.kill();
  };
  const kill = (session: Session): void => {
    if (session.kind === 'pty') session.pty.kill();
    else session.child.kill();
  };
  return Object.assign(handle, {
    count: () => sessions.size,
    list: () => [...sessions].map(([id, { kind, meta, startedAt }]) => ({ id, kind, meta, startedAt })),
    replay: async (id: string): Promise<Replay | undefined> => {
      const session = sessions.get(id);
      if (!session) return undefined;
      if (session.kind === 'pipe') return { kind: 'pipe', ...session.transcript.history() };
      const snapshot = await session.screen.snapshot();
      return snapshot && { kind: 'pty', ...snapshot };
    },
    killAll: () => sessions.forEach(kill),
  });
}

// Chunks cut lines anywhere: delivers each complete line, without its newline or a trailing \r.
function createLineSplitter(onLine: (line: string) => void): { push: (chunk: string) => void; end: () => void } {
  let rest = '';
  const emit = (line: string): void => onLine(line.endsWith('\r') ? line.slice(0, -1) : line);
  return {
    push: (chunk) => {
      let start = 0;
      for (let end = chunk.indexOf('\n'); end >= 0; end = chunk.indexOf('\n', start)) {
        emit(rest + chunk.slice(start, end));
        rest = '';
        start = end + 1;
      }
      rest += chunk.slice(start);
    },
    end: () => {
      if (rest) emit(rest);
      rest = '';
    },
  };
}

// node-pty does not report a missing command on Unix (the child just exits 1), so resolve it upfront.
function findExecutable(command: string, cwd: string, env: NodeJS.ProcessEnv): string | undefined {
  const extensions = process.platform === 'win32' ? ['', ...(env['PATHEXT'] ?? '.EXE;.CMD;.BAT').split(';')] : [''];
  const candidates =
    command.includes('/') || command.includes('\\')
      ? [isAbsolute(command) ? command : resolve(cwd, command)]
      : searchDirs(env).map((dir) => join(dir, command));
  for (const candidate of candidates) {
    for (const extension of extensions) {
      const file = candidate + extension;
      if (isExecutable(file)) return file;
    }
  }
  return undefined;
}

function isExecutable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}
