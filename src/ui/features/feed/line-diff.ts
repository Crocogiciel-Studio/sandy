import { diffLines } from 'diff';

export type DiffLine = { kind: 'added' | 'removed' | 'same'; text: string };

// An edit as lines removed, added and kept, in order. A whole-file write (empty `oldText`) is all added.
export function lineDiff(oldText: string, newText: string): DiffLine[] {
  return diffLines(oldText, newText).flatMap((change) => {
    const kind = change.added ? 'added' : change.removed ? 'removed' : 'same';
    // Every line of a change ends with a newline except perhaps the last: no empty line after it.
    return change.value.replace(/\r?\n$/, '').split(/\r?\n/).map((text) => ({ kind, text }));
  });
}
