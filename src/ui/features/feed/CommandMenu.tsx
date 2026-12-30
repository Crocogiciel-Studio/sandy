import { useEffect, useRef } from 'react';
import type { AgentCommand } from '../../../contracts/api';

interface CommandMenuProps {
  id: string;
  commands: readonly AgentCommand[];
  active: number;
  onHover: (index: number) => void;
  onPick: (command: AgentCommand) => void;
}

// The list over the composer. The focus stays in the text field, which drives it with the keyboard.
export function CommandMenu({ id, commands, active, onHover, onPick }: CommandMenuProps) {
  const list = useRef<HTMLUListElement>(null);
  // Braces matter: recent Chromium returns a promise here, which React would take for a cleanup.
  useEffect(() => {
    void list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, commands]);

  return (
    <ul ref={list} id={id} className="feed-commands" role="listbox" aria-label="Commands">
      {commands.map((command, index) => (
        <li
          key={command.name}
          id={`${id}-${index}`}
          role="option"
          aria-selected={index === active}
          title={command.description}
          onMouseMove={() => index !== active && onHover(index)}
          // Before the click, the field would lose the focus.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(command)}
        >
          <span className="feed-command-name">
            {command.name}
            {command.argumentHint && <span className="feed-command-hint"> {command.argumentHint}</span>}
          </span>
          <span className="feed-command-description">{command.description}</span>
        </li>
      ))}
    </ul>
  );
}
