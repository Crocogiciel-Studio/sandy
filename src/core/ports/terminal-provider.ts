// `pty`: a PTY shown as a screen. `pipe`: a process on plain pipes speaking whole lines (an agent's NDJSON).
export type TerminalKind = 'pty' | 'pipe';

export type LineStream = 'in' | 'out' | 'err';

export interface TranscriptEntry {
  stream: LineStream;
  line: string;
}

export interface TerminalOptions {
  kind?: TerminalKind;
  command: string;
  args: readonly string[];
  cwd: string;
  cols: number;
  rows: number;
  // Opaque to the terminal: handed back by `list` so the caller can rebuild its sessions after a restart.
  meta?: Readonly<Record<string, string>>;
}

export interface LiveTerminal {
  id: string;
  kind: TerminalKind;
  meta: Readonly<Record<string, string>>;
  startedAt: number;
}

export interface TerminalScreen {
  cols: number;
  rows: number;
  // Escape sequences that redraw the screen in a terminal of that size.
  data: string;
}

// What a client attaching must show first: the screen of a PTY, or every line a pipe session exchanged.
export type TerminalAttachment =
  | ({ kind: 'screen' } & TerminalScreen)
  // `truncated`: the oldest lines were dropped.
  | { kind: 'history'; entries: TranscriptEntry[]; truncated: boolean };

export interface TerminalProvider {
  // Resolves with the terminal id once the process runs; rejects if it cannot start.
  open(options: TerminalOptions): Promise<string>;
  // In a pipe session, `data` is one whole line, sent without its newline.
  write(id: string, data: string): void;
  resize(id: string, cols: number, rows: number): void;
  close(id: string): void;
  // Terminals that kept running while the app was closed (or are running now).
  list(): Promise<LiveTerminal[]>;
  // The screen or history of a running terminal. Live output for it is delivered only after this resolves; rejects if it ended.
  attach(id: string): Promise<TerminalAttachment>;
  onData(listener: (id: string, data: string) => void): () => void;
  // Output lines of pipe sessions.
  onLine(listener: (id: string, stream: 'out' | 'err', line: string) => void): () => void;
  onExit(listener: (id: string, exitCode: number) => void): () => void;
}

export class CommandNotFoundError extends Error {
  constructor(readonly command: string) {
    super(`Command not found: ${command}`);
    this.name = 'CommandNotFoundError';
  }
}
