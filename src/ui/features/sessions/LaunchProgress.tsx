import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LaunchPreset } from './LaunchSession';

// A formatted launch whose sandbox is being prepared, or that failed.
export interface PendingLaunch {
  id: string;
  title: string;
  startedAt: number;
  lines: readonly string[];
  cancelling?: true;
  error?: string;
  // What the form had when it launched a new sandbox.
  choices?: LaunchPreset;
}

const elapsed = (since: number): string => {
  const seconds = Math.max(0, Math.floor((Date.now() - since) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

// Shows what sbx prints, so a slow kit build can be told apart from a stuck one.
export function LaunchProgress({ launch, onCancel, onDismiss }: { launch: PendingLaunch; onCancel: () => void; onDismiss: () => void }) {
  const { title, startedAt, lines, cancelling, error } = launch;
  const failed = error !== undefined;
  const output = useRef<HTMLPreElement>(null);
  const [, tick] = useState(0);

  useEffect(() => {
    if (failed) return;
    const timer = setInterval(() => tick((count) => count + 1), 1000);
    return () => clearInterval(timer);
  }, [failed]);

  useLayoutEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight;
  }, [lines]);

  return (
    <section className="launch-progress">
      <h1>{title}</h1>
      <p className="quiet" role="status">
        {failed ? 'The session could not start.' : cancelling ? 'Cancelling…' : 'Preparing sandbox… The first launch builds its kits and can take several minutes.'}
      </p>
      {!failed && <p className="quiet">Elapsed: {elapsed(startedAt)}</p>}
      <pre ref={output} className="launch-output" tabIndex={0} aria-label="sbx output">
        {lines.length > 0 ? lines.join('\n') : 'No output from sbx yet.'}
      </pre>
      {failed && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {failed ? (
        <button type="button" onClick={onDismiss}>
          Back
        </button>
      ) : (
        <button type="button" disabled={cancelling} onClick={onCancel}>
          Cancel
        </button>
      )}
    </section>
  );
}
