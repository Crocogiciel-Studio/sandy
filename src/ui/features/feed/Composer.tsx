import { useEffect, useId, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type RefObject } from 'react';
import type { ActionResult, AgentCommand, PrepareDropResult } from '../../../contracts/api';
import { formatDroppedPaths } from '../terminal/dropped-paths';
import { MAX_IMAGE_BYTES, PASTABLE_IMAGES } from '../terminal/Terminal';
import { awaitingArguments, prependCommand, suggestCommands } from './command-menu';
import { CommandMenu } from './CommandMenu';

const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause));

// A command to put in front of the draft; a new object each time it is asked.
export interface CommandInsertion {
  command: string;
}

interface ComposerProps {
  sessionId: string;
  ended: boolean;
  commands: readonly AgentCommand[];
  dropTarget: RefObject<HTMLElement | null>;
  insertion?: CommandInsertion;
}

// Enter sends, Shift+Enter adds a line, "/" lists the agent's commands. Files dropped anywhere on `dropTarget` and pasted images become sandbox paths in the text.
export function Composer({ sessionId, ended, commands, dropTarget, insertion }: ComposerProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const field = useRef<HTMLTextAreaElement>(null);
  const menuId = useId();
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const suggested = useMemo(() => (ended || dismissed ? [] : suggestCommands(commands, text.slice(0, caret))), [commands, text, caret, ended, dismissed]);
  const selected = suggested[Math.min(active, suggested.length - 1)];
  const awaited = awaitingArguments(commands, text);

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

  // Replaces what was typed of the name, and leaves the caret where its arguments go.
  function complete(command: AgentCommand): void {
    const completed = `${command.name} `;
    setText(completed + text.slice(caret).trimStart());
    moveCaret(completed.length);
  }

  function moveCaret(at: number): void {
    setCaret(at);
    requestAnimationFrame(() => field.current?.setSelectionRange(at, at));
  }

  useEffect(() => {
    if (!insertion) return;
    setText((draft) => prependCommand(insertion.command, draft));
    moveCaret(insertion.command.length + 1);
    field.current?.focus();
  }, [insertion]);

  // True when the key was for the list of commands.
  function onMenuKey(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!selected || event.nativeEvent.isComposing || event.shiftKey) return false;
    const at = suggested.indexOf(selected);
    if (event.key === 'ArrowDown') setActive((at + 1) % suggested.length);
    else if (event.key === 'ArrowUp') setActive((at - 1 + suggested.length) % suggested.length);
    else if (event.key === 'Escape') setDismissed(true);
    // A name typed in full is sent by Enter, like any message.
    else if (event.key === 'Tab' || (event.key === 'Enter' && text.trim() !== selected.name)) complete(selected);
    else return false;
    event.preventDefault();
    return true;
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (onMenuKey(event)) return;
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
      {selected && <CommandMenu id={menuId} commands={suggested} active={suggested.indexOf(selected)} onHover={setActive} onPick={complete} />}
      {awaited && (
        <p className="feed-command-awaited">
          {awaited.name} <span className="feed-command-hint">{awaited.argumentHint}</span>
        </p>
      )}
      <div className="feed-composer-row">
        <textarea
          ref={field}
          rows={1}
          aria-label="Message to the agent"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={selected !== undefined}
          aria-controls={selected ? menuId : undefined}
          aria-activedescendant={selected ? `${menuId}-${suggested.indexOf(selected)}` : undefined}
          placeholder={ended ? 'Session ended' : commands.length > 0 ? 'Message the agent, or type / for commands' : 'Message the agent'}
          value={text}
          disabled={ended}
          onChange={(event) => {
            setText(event.target.value);
            setCaret(event.target.selectionStart);
            setActive(0);
            setDismissed(false);
          }}
          onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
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
