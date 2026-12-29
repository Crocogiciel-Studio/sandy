import { useCallback, useEffect, useRef, useState } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { Terminal as XTerm } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import type { PrepareDropResult, StartSessionResult } from '../../../contracts/api';
import { BlockedHosts } from './BlockedHosts';
import { formatDroppedPaths } from './dropped-paths';
import { listContinuationFor } from './list-continuation';
import { lineEditInputFor } from './line-edit-key';
import { newlineInputFor } from './newline-key';
import { PROVISIONAL_HINT, type SessionState } from '../sessions/session-state';
import { canTellAgent, retryMessage } from './retry-after-allow';
import { ACTIVITY_OSC, type Activity, parseActivity } from './session-activity';
import { currentTerminalTheme, followSystemTheme, terminalFont } from './terminal-theme';

const PASTABLE_IMAGES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
// Enter sent in the same chunk as a paste is read as part of the paste: it follows a moment later.
const SUBMIT_DELAY_MS = 150;

export interface TerminalSession {
  id: string;
  xterm: XTerm;
  fit: FitAddon;
  // Stops listening to the PTY and frees the xterm; the PTY itself is closed separately.
  dispose(): void;
}

// A started session, with the screen to redraw first when it was already running.
export type StartedTerminal = StartSessionResult | { ok: true; id: string; screen: { cols: number; rows: number; data: string } };

// Starts a session and wires it to a fresh xterm before any output can be missed.
// The xterm lives outside React so StrictMode remounts do not lose output.
export async function openTerminal(
  start: (cols: number, rows: number) => Promise<StartedTerminal>,
  onExit: (id: string, exitCode: number) => void,
  onActivity: (id: string, activity: Activity) => void,
  onTitle: (id: string, title: string) => void = () => undefined,
): Promise<{ ok: true; session: TerminalSession } | { ok: false; message: string }> {
  const { terminal } = window.sandy;
  // The font is loaded lazily: xterm measures its cells once, so a fallback font at that moment
  // skews every column until the next resize.
  await document.fonts.load(`13px ${terminalFont()}`).catch(() => undefined);
  const xterm = new XTerm({
    allowProposedApi: true,
    cursorBlink: true,
    fontFamily: terminalFont(),
    fontSize: 13,
    theme: currentTerminalTheme(),
    // xterm's own handler opens a blank window before setting its address, which sandy refuses.
    // The address is confirmed because the text of the link can show another one.
    linkHandler: {
      activate: (_event, uri) => {
        if (window.confirm(`Open this link in your browser?\n\n${uri}`)) window.open(uri, '_blank', 'noopener');
      },
    },
  });
  // Agents lay out their status bars with recent Unicode widths (emoji take two cells).
  xterm.loadAddon(new Unicode11Addon());
  xterm.unicode.activeVersion = '11';
  const offTheme = followSystemTheme((theme) => {
    xterm.options.theme = theme;
  });
  const fit = new FitAddon();
  xterm.loadAddon(fit);
  // Hooks of agents that have them report their state here; the sequence is swallowed, never drawn.
  const activityOf: { id?: string } = {};
  xterm.parser.registerOscHandler(ACTIVITY_OSC, (payload) => {
    const activity = parseActivity(payload);
    if (activity && activityOf.id !== undefined) onActivity(activityOf.id, activity);
    return true;
  });

  // Agents name their session through the terminal title; the caller decides what is worth keeping.
  xterm.onTitleChange((title) => {
    if (activityOf.id !== undefined) onTitle(activityOf.id, title);
  });

  const started: { id?: string } = {};
  const early: Array<() => void> = [];
  const route = (eventId: string, deliver: () => void): void => {
    if (started.id === undefined) early.push(() => eventId === started.id && deliver());
    else if (eventId === started.id) deliver();
  };
  const offData = terminal.onData((eventId, data) => route(eventId, () => xterm.write(data)));
  const offExit = terminal.onExit((eventId, exitCode) =>
    route(eventId, () => {
      offData();
      offExit();
      onExit(eventId, exitCode);
    }),
  );

  const result = await start(xterm.cols, xterm.rows);
  if (!result.ok) {
    offData();
    offExit();
    offTheme();
    xterm.dispose();
    return result;
  }
  started.id = result.id;
  activityOf.id = result.id;
  // A session that kept running: the xterm takes the size its screen was drawn at, then the screen,
  // before the output that arrived while attaching.
  if ('screen' in result) {
    xterm.resize(result.screen.cols, result.screen.rows);
    xterm.write(result.screen.data);
  }
  early.splice(0).forEach((deliver) => deliver());
  xterm.onData((data) => terminal.write(result.id, data));
  // Cmd+Left/Right/Backspace edit the line; Cmd/Ctrl/Shift+Enter inserts a newline instead of submitting; xterm alone cannot tell them apart.
  xterm.attachCustomKeyEventHandler((event) => {
    const lineEdit = lineEditInputFor(event);
    if (lineEdit !== undefined) {
      event.preventDefault();
      terminal.write(result.id, lineEdit);
      return false;
    }
    const newline = newlineInputFor(event);
    if (newline === undefined) return true;
    event.preventDefault();
    const buffer = xterm.buffer.active;
    const row = buffer.getLine(buffer.baseY + buffer.cursorY)?.translateToString(true) ?? '';
    terminal.write(result.id, listContinuationFor(row, buffer.cursorX) ?? newline);
    return false;
  });
  xterm.onResize(({ cols, rows }) => terminal.resize(result.id, cols, rows));
  const dispose = (): void => {
    offData();
    offExit();
    offTheme();
    xterm.dispose();
  };
  return { ok: true, session: { id: result.id, xterm, fit, dispose } };
}

// Stays mounted while hidden (display: none) so switching sessions never clears or cuts one.
interface TerminalProps {
  session: TerminalSession;
  visible: boolean;
  ended: boolean;
  title: string;
  // The name is still the agent's: the agent has not named the session yet.
  provisional: boolean;
  projectPath: string;
  state: SessionState;
  stateText: string;
}

export function Terminal({ session, visible, ended, title, provisional, projectPath, state, stateText }: TerminalProps) {
  const container = useRef<HTMLDivElement>(null);
  const [dropError, setDropError] = useState<string>();
  // Allowed hosts the agent has not been told about yet.
  const retries = useRef<string[]>([]);

  // Types and submits one message for every waiting host: a working agent queues it, an idle one starts a turn.
  const tellAgent = useCallback((): void => {
    if (retries.current.length === 0 || !canTellAgent(state)) return;
    session.xterm.paste(retryMessage(retries.current.splice(0)));
    setTimeout(() => window.sandy.terminal.write(session.id, '\r'), SUBMIT_DELAY_MS);
  }, [session, state]);
  useEffect(tellAgent, [tellAgent]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    if (!session.xterm.element) session.xterm.open(element);
    session.fit.fit();
    const observer = new ResizeObserver(() => session.fit.fit());
    observer.observe(element);

    let disposed = false;
    // Types the paths the agent can open, or shows why not; nothing is typed on failure.
    const deliver = (prepared: Promise<PrepareDropResult>): void => {
      setDropError(undefined);
      prepared
        .then((result) => {
          if (disposed) return;
          if (result.ok) session.xterm.paste(formatDroppedPaths(result.paths));
          else setDropError(result.message);
        })
        .catch((error: unknown) => !disposed && setDropError(error instanceof Error ? error.message : String(error)));
    };
    const onDragOver = (event: DragEvent): void => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    // Paste (bracketed when the agent asks for it) types the paths without pressing Enter.
    const onDrop = (event: DragEvent): void => {
      event.preventDefault();
      const hostPaths = window.sandy.files.pathsFor([...(event.dataTransfer?.files ?? [])]);
      session.xterm.focus();
      if (hostPaths.length > 0) deliver(window.sandy.session.prepareDrop(session.id, hostPaths));
    };
    // Captured before xterm sees it: a text-free image (a screenshot) takes over the paste,
    // anything with text (spreadsheet cells, a copied file name) keeps the normal path.
    const onPaste = (event: ClipboardEvent): void => {
      if (event.clipboardData?.getData('text/plain')) return;
      const image = [...(event.clipboardData?.files ?? [])].find((file) => PASTABLE_IMAGES.includes(file.type));
      if (!image) return;
      if (image.size > MAX_IMAGE_BYTES) return setDropError('Image too large (20 MB maximum).');
      event.preventDefault();
      event.stopPropagation();
      deliver(image.arrayBuffer().then((bytes) => window.sandy.session.pasteImage(session.id, bytes, image.type)));
    };
    element.addEventListener('dragover', onDragOver);
    element.addEventListener('drop', onDrop);
    element.addEventListener('paste', onPaste, true);
    return () => {
      disposed = true;
      observer.disconnect();
      element.removeEventListener('dragover', onDragOver);
      element.removeEventListener('drop', onDrop);
      element.removeEventListener('paste', onPaste, true);
    };
  }, [session]);

  useEffect(() => {
    if (!visible) return;
    session.fit.fit();
    session.xterm.focus();
  }, [session, visible]);

  return (
    <div className="terminal" data-state={ended ? 'ended' : 'running'} style={{ display: visible ? 'flex' : 'none' }}>
      <header className="terminal-header">
        <span className="dot" data-state={state} aria-hidden="true" />
        <strong className="session-name" data-provisional={provisional || undefined} title={provisional ? PROVISIONAL_HINT : title}>
          {title}
        </strong>
        <span className="quiet" title={projectPath}>
          {projectPath.split(/[\\/]/).filter(Boolean).at(-1) ?? projectPath}
        </span>
        <span className="row-state" data-state={state} role="status">
          {stateText}
        </span>
      </header>
      <BlockedHosts
        sessionId={session.id}
        active={visible && !ended}
        onAllowed={(host) => {
          retries.current.push(host);
          tellAgent();
        }}
      />
      <div ref={container} className="terminal-screen" />
      {dropError && (
        <p role="alert" className="error">
          {dropError}
        </p>
      )}
    </div>
  );
}
