// Messages between the node-pty adapter (main process) and the pty-host utilityProcess.
// `pty`: a terminal. `pipe`: a process on plain pipes whose stdio is NDJSON, journaled line by line.
export type SessionKind = 'pty' | 'pipe';

export type LineStream = 'in' | 'out' | 'err';

export interface TranscriptEntry {
  stream: LineStream;
  line: string;
}

export type PtyRequest =
  | { type: 'open'; id: string; kind?: SessionKind; command: string; args: string[]; cwd: string; cols: number; rows: number; env?: Record<string, string>; meta?: Record<string, string> }
  // In a `pipe` session, `data` is one whole line without its newline.
  | { type: 'write'; id: string; data: string }
  | { type: 'resize'; id: string; cols: number; rows: number }
  | { type: 'close'; id: string };

export type PtyEvent =
  | { type: 'opened'; id: string }
  | { type: 'open-failed'; id: string; reason: 'command-not-found' | 'spawn-error'; message: string }
  | { type: 'data'; id: string; data: string }
  | { type: 'line'; id: string; stream: 'out' | 'err'; line: string }
  | { type: 'exit'; id: string; exitCode: number };

// Wire protocol between the main process and the detached pty-host, one JSON message per line.
// Bump when a message changes shape; `hello` and `shutdown` never change shape, so any version can stop another.
export const PROTOCOL_VERSION = 2;

export interface SessionInfo {
  id: string;
  kind: SessionKind;
  // Opaque to the host: what the app needs to rebuild its session list after a restart.
  meta: Record<string, string>;
  startedAt: number;
}

export type ClientMessage =
  | { type: 'hello'; token: string; protocol: number }
  | { type: 'shutdown' }
  | { type: 'list' }
  // The host answers with `snapshot` (`history` for a pipe session, or `attach-failed`); live output follows it, never precedes it.
  | { type: 'attach'; id: string }
  | PtyRequest;

export type HostMessage =
  | { type: 'hello-ok'; protocol: number }
  | { type: 'hello-refused' }
  | { type: 'sessions'; sessions: SessionInfo[] }
  | { type: 'snapshot'; id: string; cols: number; rows: number; data: string }
  // Sent in parts so no message outgrows the framing limit; `more` until the last. `truncated`: the oldest lines were dropped.
  | { type: 'history'; id: string; entries: TranscriptEntry[]; truncated: boolean; more: boolean }
  | { type: 'attach-failed'; id: string }
  | PtyEvent;
