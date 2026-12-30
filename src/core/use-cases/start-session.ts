import type { FeedEvent, SessionView } from '../domain/feed';
import { sessionName } from '../domain/session-name';
import type { WorkspaceMode } from '../domain/workspace-mode';
import type { AgentCodec, AgentProtocol } from '../ports/agent-protocol';
import type { PrepareProgress, SandboxProvider } from '../ports/sandbox-provider';
import type { TerminalProvider } from '../ports/terminal-provider';

export interface SessionDeps {
  sandbox: SandboxProvider;
  terminal: TerminalProvider;
  // Agents that can be shown in the formatted view.
  protocols: readonly AgentProtocol[];
  // Follows the sandbox's preparation, the slow part of a formatted launch.
  progress?: PrepareProgress;
}

export interface StartSession {
  agent: string;
  projectPath: string;
  cols: number;
  rows: number;
  view: SessionView;
  // Mounted when missing.
  workspace?: WorkspaceMode;
  // Every kit of the agent when missing.
  kits?: readonly string[];
  // Makes the sandbox new instead of the project's usual one.
  suffix?: string;
}

// `feed`: set for a formatted session, with the codec that speaks to its agent and what its first lines meant.
export interface OpenedSession {
  id: string;
  feed?: { codec: AgentCodec; events: FeedEvent[] };
}

export interface AgentSession {
  agent: string;
  name: string;
  projectPath: string;
  cols: number;
  rows: number;
  view: SessionView;
  // Creates the sandbox on a clone; never set for an existing one.
  clone?: boolean;
  // Kits of a new sandbox, every one of the agent when missing; empty for an existing one.
  kits?: readonly string[];
  // A conversation of this sandbox's agent to continue in the formatted view.
  resumeId?: string;
}

// Opens the formatted view when asked and the agent has a protocol, a terminal on `terminalCommand` otherwise.
export async function openAgentSession(
  deps: SessionDeps,
  { agent, name, projectPath, cols, rows, view, clone = false, kits, resumeId }: AgentSession,
  terminalCommand: () => { command: string; args: string[] },
): Promise<OpenedSession> {
  const protocol = view === 'formatted' ? deps.protocols.find((one) => one.agent === agent) : undefined;
  const meta = { sandboxName: name, projectPath, agent };
  if (!protocol) {
    const { command, args } = terminalCommand();
    return { id: await deps.terminal.open({ command, args, cwd: projectPath, cols, rows, meta: { ...meta, view: 'terminal' } }) };
  }
  // sbx exec needs a running sandbox, and `sbx run -d` creates it with its kits.
  await deps.sandbox.prepare({ agent, projectPath, name, clone, kits }, deps.progress);
  deps.progress?.signal?.throwIfAborted();
  const codec = protocol.open({ cwd: projectPath, ...(resumeId ? { resumeId } : {}) });
  const { command, args } = deps.sandbox.streamCommand({ name, projectPath, argv: codec.args() });
  const id = await deps.terminal.open({
    kind: 'pipe',
    command,
    args,
    cwd: projectPath,
    cols,
    rows,
    meta: { ...meta, view: 'formatted', ...(resumeId ? { resumeId } : {}) },
  });
  // Decoded like every line written to the agent, so a replayed history gives the same state.
  const events = codec.initialLines().flatMap((line) => {
    deps.terminal.write(id, line);
    return codec.decode('in', line);
  });
  return { id, feed: { codec, events } };
}

// Opens a session of the agent in a new sandbox of the project.
export async function startSession(deps: SessionDeps, { agent, projectPath, cols, rows, view, workspace, kits, suffix }: StartSession): Promise<OpenedSession> {
  const name = sessionName(agent, projectPath, suffix);
  const clone = workspace === 'cloned';
  return openAgentSession(deps, { agent, name, projectPath, cols, rows, view, clone, kits }, () =>
    deps.sandbox.sessionCommand({ agent, projectPath, name, clone, kits }),
  );
}
