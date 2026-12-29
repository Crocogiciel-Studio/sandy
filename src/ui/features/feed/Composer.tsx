import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type RefObject } from 'react';
import type { ActionResult, PrepareDropResult } from '../../../contracts/api';
import { formatDroppedPaths } from '../terminal/dropped-paths';
import { MAX_IMAGE_BYTES, PASTABLE_IMAGES } from '../terminal/Terminal';

const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause));

// Enter sends, Shift+Enter adds a line. Files dropped anywhere on `dropTarget` and pasted images become sandbox paths in the text.
export function Composer({ sessionId, ended, dropTarget }: { sessionId: string; ended: boolean; dropTarget: RefObject<HTMLElement | null> }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const field = useRef<HTMLTextAreaElement>(null);

  async function send(): Promise<void> {
    if (!text.trim() || sending || ended) return;
    setError(undefined);
    setSending(true);
    const result: ActionResult = await window.sandy.feed.send(sessionId, { type: 'message', text }).catch((cause: unknown) => ({ ok: false, message: messageOf(cause) }));
    setSending(false);
    if (result.ok) setText('');
    else setError(result.message);
  }

  // Inserts at the caret, so a path lands where the user was typing.
  function insert(prepared: Promise<PrepareDropResult>): void {
    setError(undefined);
    prepared
      .then((result) => {
        if (!result.ok) return setError(result.message);
        const element = field.current;
        const paths = formatDroppedPaths(result.paths);
        setText((current) => {
          const at = element?.selectionStart ?? current.length;
          return current.slice(0, at) + paths + current.slice(element?.selectionEnd ?? at);
        });
        element?.focus();
      })
      .catch((cause: unknown) => setError(messageOf(cause)));
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send();
  }

  useEffect(() => {
    const element = dropTarget.current;
    if (!element || ended) return;
    const onDragOver = (event: DragEvent): void => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    const onDrop = (event: DragEvent): void => {
      const hostPaths = window.sandy.files.pathsFor([...(event.dataTransfer?.files ?? [])]);
      if (hostPaths.length === 0) return;
      event.preventDefault();
      insert(window.sandy.session.prepareDrop(sessionId, hostPaths));
    };
    element.addEventListener('dragover', onDragOver);
    element.addEventListener('drop', onDrop);
    return () => {
      element.removeEventListener('dragover', onDragOver);
      element.removeEventListener('drop', onDrop);
    };
    // `insert` only uses state setters and refs.
  }, [dropTarget, sessionId, ended]);

  // A text-free image (a screenshot) becomes a file in the sandbox; anything with text pastes as usual.
  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>): void {
    if (event.clipboardData.getData('text/plain')) return;
    const image = [...event.clipboardData.files].find((file) => PASTABLE_IMAGES.includes(file.type));
    if (!image) return;
    event.preventDefault();
    if (image.size > MAX_IMAGE_BYTES) return setError('Image too large (20 MB maximum).');
    insert(image.arrayBuffer().then((bytes) => window.sandy.session.pasteImage(sessionId, bytes, image.type)));
  }

  return (
    <form
      className="feed-composer"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="feed-composer-row">
        <textarea
          ref={field}
          rows={1}
          aria-label="Message to the agent"
          placeholder={ended ? 'Session ended' : 'Message the agent'}
          value={text}
          disabled={ended}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
        />
        <button type="submit" disabled={ended || sending || !text.trim()}>
          Send
        </button>
      </div>
    </form>
  );
}
