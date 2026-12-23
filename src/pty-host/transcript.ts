import type { TranscriptEntry } from '../contracts/pty-messages';

// Large tool outputs are what fill it: wide enough for a long session.
export const DEFAULT_TRANSCRIPT_BYTES = 256 * 1024 * 1024;

export interface History {
  entries: TranscriptEntry[];
  // The oldest lines were dropped: the replay is not the whole session.
  truncated: boolean;
}

// Every line a pipe session exchanged, bounded in bytes by dropping the oldest ones.
export interface Transcript {
  add(entry: TranscriptEntry): void;
  history(): History;
}

export function createTranscript(maxBytes = DEFAULT_TRANSCRIPT_BYTES): Transcript {
  let entries: TranscriptEntry[] = [];
  // Dropped entries stay before `head` until compaction: shifting one by one would be quadratic.
  let head = 0;
  let bytes = 0;
  let truncated = false;
  return {
    add(entry) {
      entries.push(entry);
      bytes += Buffer.byteLength(entry.line);
      while (bytes > maxBytes && head < entries.length) {
        bytes -= Buffer.byteLength(entries[head]!.line);
        head += 1;
        truncated = true;
      }
      if (head > 1024 && head * 2 > entries.length) {
        entries = entries.slice(head);
        head = 0;
      }
    },
    history: () => ({ entries: entries.slice(head), truncated }),
  };
}
