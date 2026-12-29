import type { TranscriptEntry } from '../contracts/pty-messages';

// Large tool outputs are what fill it. The host holds every session's: strings take twice their UTF-8 size in memory.
export const DEFAULT_TRANSCRIPT_BYTES = 32 * 1024 * 1024;
// The first lines carry the handshake (Codex's thread id, Claude's init) a replayed codec needs: never dropped.
export const PINNED_ENTRIES = 64;

export interface History {
  entries: TranscriptEntry[];
  // Lines after the pinned head were dropped: the replay is not the whole session.
  truncated: boolean;
}

// Every line a pipe session exchanged, bounded in bytes by dropping the oldest ones after the pinned head.
export interface Transcript {
  add(entry: TranscriptEntry): void;
  history(): History;
}

export function createTranscript(maxBytes = DEFAULT_TRANSCRIPT_BYTES): Transcript {
  let entries: TranscriptEntry[] = [];
  // Dropped entries sit between the pinned head and `head` until compaction: shifting one by one would be quadratic.
  let head = PINNED_ENTRIES;
  let bytes = 0;
  let truncated = false;
  const pinned = () => entries.slice(0, PINNED_ENTRIES);
  return {
    add(entry) {
      entries.push(entry);
      bytes += Buffer.byteLength(entry.line);
      while (bytes > maxBytes && head < entries.length) {
        bytes -= Buffer.byteLength(entries[head]!.line);
        head += 1;
        truncated = true;
      }
      const dropped = head - PINNED_ENTRIES;
      if (dropped > 1024 && dropped * 2 > entries.length) {
        entries = [...pinned(), ...entries.slice(head)];
        head = PINNED_ENTRIES;
      }
    },
    history: () => ({ entries: [...pinned(), ...entries.slice(head)], truncated }),
  };
}
