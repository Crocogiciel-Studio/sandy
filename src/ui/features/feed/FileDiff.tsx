import { useMemo } from 'react';
import type { TextEdit } from '../../../contracts/api';
import { lineDiff } from './line-diff';

// A whole new file can be long: past this, the rest is counted, not drawn.
const MAX_LINES = 400;

const MARK = { added: '+', removed: '-', same: ' ' } as const;

export function FileDiff({ edits }: { edits: readonly TextEdit[] }) {
  const lines = useMemo(() => edits.flatMap((edit, index) => [...(index > 0 ? [undefined] : []), ...lineDiff(edit.oldText, edit.newText)]), [edits]);
  const shown = lines.slice(0, MAX_LINES);
  return (
    <div className="feed-diff" role="group" aria-label="Changes">
      {shown.map((line, index) =>
        line === undefined ? (
          <div key={index} className="diff-gap" aria-hidden="true">
            …
          </div>
        ) : (
          <div key={index} className="diff-line" data-kind={line.kind}>
            <span className="diff-mark" aria-label={line.kind === 'same' ? undefined : line.kind}>
              {MARK[line.kind]}
            </span>
            {line.text}
          </div>
        ),
      )}
      {lines.length > shown.length && <div className="diff-gap">{lines.length - shown.length} more lines</div>}
    </div>
  );
}
