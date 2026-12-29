import { describe, expect, it } from 'vitest';
import { createTranscript, PINNED_ENTRIES } from './transcript';

const out = (line: string) => ({ stream: 'out' as const, line });

describe('createTranscript', () => {
  it('keeps everything within its bound', () => {
    const transcript = createTranscript(100);
    ['a', 'b'].forEach((line) => transcript.add(out(line)));
    expect(transcript.history()).toEqual({ entries: [out('a'), out('b')], truncated: false });
  });

  it('never drops the pinned head, and drops the oldest lines after it', () => {
    const head = Array.from({ length: PINNED_ENTRIES }, (_, index) => out(`h${index}`.padEnd(4, '.')));
    const transcript = createTranscript(PINNED_ENTRIES * 4 + 8);
    head.forEach((entry) => transcript.add(entry));
    ['aaaa', 'bbbb', 'cccc', 'dddd'].forEach((line) => transcript.add(out(line)));
    expect(transcript.history()).toEqual({ entries: [...head, out('cccc'), out('dddd')], truncated: true });
  });

  it('keeps the pinned head through compaction', () => {
    const line = (index: number) => out(`${index}`.padStart(5, '0'));
    // The head, then room for the 2 most recent lines.
    const transcript = createTranscript(PINNED_ENTRIES * 5 + 10);
    for (let index = 0; index < 5_000; index++) transcript.add(line(index));
    expect(transcript.history()).toEqual({
      entries: [...Array.from({ length: PINNED_ENTRIES }, (_, index) => line(index)), line(4_998), line(4_999)],
      truncated: true,
    });
  });
});
