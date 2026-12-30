import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { AgentCommand } from '../../../contracts/api';
import { CopyButton } from '../clipboard/CopyButton';
import { sessionState, type OpenSession } from '../sessions/session-state';
import { GOOD_HABITS, SITUATIONS, commandFor, insertChoice, type GuideStep, type InsertChoice } from './aidd-guide';

const NO_COMMANDS: readonly AgentCommand[] = [];
const NEVER_CHANGES = () => () => undefined;

const HELP: Record<InsertChoice, string> = {
  insert: 'Insert puts a command in your session without sending it. Add your request after it, then press Enter.',
  wait: 'The agent is waiting for your answer in the terminal. Answer it first, then you can insert a command.',
  'copy-only': 'Copy a command, paste it into a Claude or Codex session, add your request after it, then press Enter.',
  missing: 'Some of these commands are not in this session: its sandbox probably lacks the AIDD kit. To get them, create a new sandbox with the AIDD kit ticked.',
};

// It lands at the cursor, and agents read a command only at the start of a message.
const TERMINAL_INSERT_HELP = `${HELP.insert} In a terminal, insert it before you type anything.`;

interface Props {
  id: string;
  open: boolean;
  // The session on screen, if any.
  session?: OpenSession;
  onClose: () => void;
  onInsert: (session: OpenSession, command: string) => void;
}

// Stays mounted while closed, so it reopens on the same situation.
export function GuidePanel({ id, open, session, onClose, onInsert }: Props) {
  const [situationId, setSituationId] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const helpId = useId();
  const feed = session?.view === 'formatted' ? session.session : undefined;
  const commands = useSyncExternalStore(feed?.subscribe ?? NEVER_CHANGES, () => feed?.snapshot().feed.commands ?? NO_COMMANDS);

  // The keyboard follows what is shown: a terminal keeps Tab for itself, so the panel could not be reached from it.
  useEffect(() => {
    if (open) heading.current?.focus();
  }, [open, situationId]);

  const situation = SITUATIONS.find((one) => one.id === situationId);
  const target = session && { agent: session.agent, view: session.view, state: sessionState(session), commands };
  const offer = ({ skill }: GuideStep): { command: string; choice: InsertChoice } => {
    const command = commandFor(session?.agent, skill);
    return { command, choice: insertChoice(command, target) };
  };
  const choices = [...(situation?.steps ?? []), ...(situation?.stepByStep ?? [])].map((step) => offer(step).choice);
  const help = choices.includes('missing') ? 'missing' : choices[0];

  const list = (steps: readonly GuideStep[]) => (
    <ol className="guide-steps">
      {steps.map((step) => {
        const { command, choice } = offer(step);
        return (
          <li key={step.skill}>
            <p className="guide-what">{step.what}</p>
            <p className="guide-why">{step.why}</p>
            <code className="guide-command">{command}</code>
            <div className="guide-actions">
              {session && (choice === 'insert' || choice === 'wait') && (
                <button type="button" className="guide-insert" aria-label={`Insert ${command}`} aria-describedby={helpId} disabled={choice === 'wait'} onClick={() => onInsert(session, command)}>
                  Insert
                </button>
              )}
              <CopyButton text={command} label={`Copy ${command}`} />
              {choice === 'missing' && <span className="quiet">Not available in this session</span>}
            </div>
            {step.example && (
              <p className="guide-example">
                Then add, for example: <q>{step.example}</q>
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );

  return (
    <aside id={id} className="guide" aria-labelledby={titleId} hidden={!open}>
      <header className="guide-header">
        <h2 id={titleId}>AIDD guide</h2>
        <button type="button" aria-label="Close the guide" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="guide-body">
        {situation ? (
          <>
            <button type="button" className="guide-back" onClick={() => setSituationId(undefined)}>
              <span className="chevron" aria-hidden="true" />
              All situations
            </button>
            <h3 ref={heading} tabIndex={-1}>
              {situation.title}
            </h3>
            {help && (
              <p id={helpId} className="guide-help" data-choice={help}>
                {help === 'insert' && session?.view === 'terminal' ? TERMINAL_INSERT_HELP : HELP[help]}
              </p>
            )}
            {list(situation.steps)}
            {situation.stepByStep && (
              <>
                <h4>Or one step at a time</h4>
                {list(situation.stepByStep)}
              </>
            )}
          </>
        ) : (
          <>
            <h3 ref={heading} tabIndex={-1}>
              What do you want to do?
            </h3>
            <p className="guide-help">AIDD gives your agent ready-made commands for each stage of a project. Pick your situation to see which ones to use, and in what order. They come with the AIDD kit, ticked by default for a new Claude or Codex sandbox.</p>
            <ul className="guide-situations">
              {SITUATIONS.map(({ id: one, title, hint }) => (
                <li key={one}>
                  <button type="button" onClick={() => setSituationId(one)}>
                    {title}
                    <span className="quiet">{hint}</span>
                  </button>
                </li>
              ))}
            </ul>
            <h4>Good habits</h4>
            <ul className="guide-habits">
              {GOOD_HABITS.map(({ title, hint }) => (
                <li key={title}>
                  {title}
                  <span className="quiet">{hint}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </aside>
  );
}
