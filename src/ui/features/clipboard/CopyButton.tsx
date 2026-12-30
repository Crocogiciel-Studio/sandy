import { useCopy } from './use-copy';

// `label` says what is copied, for screen readers and on hover.
export function CopyButton({ text, label, children = 'Copy', className = 'copy' }: { text: string; label: string; children?: string; className?: string }) {
  const [state, copy] = useCopy();
  return (
    <button type="button" className={className} data-copy={state} onClick={() => copy(text)} aria-label={label} title={label}>
      <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : children}</span>
    </button>
  );
}
