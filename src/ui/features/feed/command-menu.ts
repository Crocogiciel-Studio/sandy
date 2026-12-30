import type { AgentCommand } from '../../../contracts/api';

// Lower is better; undefined when it does not match.
function rankOf({ name, aliases = [] }: AgentCommand, query: string): number | undefined {
  const bare = name.slice(1).toLowerCase();
  if (bare === query) return 0;
  if (bare.startsWith(query)) return 1;
  // "plan" finds "aidd-dev:01-plan".
  if (bare.split(/[:_-]/).some((part) => part.startsWith(query)) || aliases.some((alias) => alias.toLowerCase().startsWith(query))) return 2;
  return bare.includes(query) ? 3 : undefined;
}

// The commands to offer for what is typed before the caret, best first. Commands only work at the start of a message.
// "/" lists them for every agent, even one whose own names start with another sign.
export function suggestCommands(commands: readonly AgentCommand[], beforeCaret: string): AgentCommand[] {
  const typed = /^([/$])(\S*)$/.exec(beforeCaret);
  if (!typed) return [];
  const query = typed[2]!.toLowerCase();
  return commands
    .filter((command) => typed[1] === '/' || command.name.startsWith(typed[1]!))
    .flatMap((command) => {
      const rank = rankOf(command, query);
      return rank === undefined ? [] : [{ command, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ command }) => command);
}

const LONE_AIDD_COMMAND = /^\s*[/$]aidd-[\w-]+:[\w-]+\s*$/;

// A draft with the command in front of it, unless it already starts with it. An AIDD command left without a request is replaced.
export function prependCommand(command: string, draft: string): string {
  if (draft.trimStart().split(/\s/, 1)[0] === command) return draft;
  return `${command} ${LONE_AIDD_COMMAND.test(draft) ? '' : draft}`;
}

// The command just completed, while its arguments are still to type.
export function awaitingArguments(commands: readonly AgentCommand[], text: string): AgentCommand | undefined {
  const name = /^(\S+)\s+$/.exec(text)?.[1];
  return name ? commands.find((command) => command.name === name && command.argumentHint) : undefined;
}
