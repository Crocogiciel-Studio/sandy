import type { PolicyLog } from '../domain/blocked-domain';

export interface SessionCommand {
  command: string;
  args: string[];
}

// Whether sbx is signed in to Docker. `unknown`: sbx could not tell, so sandy does not block on it.
export type SignInState = 'signed-in' | 'signed-out' | 'unknown';

// A sandbox as `sbx` reports it, whoever created it.
export interface SandboxInfo {
  name: string;
  agent: string;
  status: string;
  workspaces: string[];
  lastUsedAt?: string;
  // Set when it works on a private Git clone instead of the mounted workspace.
  cloned?: boolean;
}

// Follows a long sandbox operation: each line it prints, and a way to give up on it.
export interface PrepareProgress {
  onOutput?: (line: string) => void;
  signal?: AbortSignal;
}

export interface SandboxProvider {
  // The installed sbx version, or undefined when sbx is not installed. Rejects when sbx cannot report it.
  checkInstall(): Promise<{ version: string } | undefined>;
  // Never rejects: any failure to find out reads as `unknown`.
  checkSignIn(): Promise<SignInState>;
  // The interactive command that signs in (browser OAuth); it must run in a terminal.
  signInCommand(): SessionCommand;
  listAgents(): readonly string[];
  // Rejects when sandboxes cannot be listed (sbx missing, not signed in...).
  list(): Promise<SandboxInfo[]>;
  // Rejects when the copy fails.
  copyIn(request: { sandboxName: string; hostPath: string; sandboxPath: string }): Promise<void>;
  // Whether the sandbox works on a private Git clone of the project. Never rejects: any failure to find out reads as mounted.
  isCloned(request: { name: string; projectPath: string }): Promise<boolean>;
  // Never rejects: false also when sbx fails.
  fileExists(request: { sandboxName: string; path: string }): Promise<boolean>;
  // `clone`: creates the sandbox on a private Git clone of the project. Only for a new one; same for `prepare`.
  sessionCommand(request: { agent: string; projectPath: string; name: string; clone?: boolean }): SessionCommand;
  // Creates the sandbox (kits included) or restarts it, without starting a session. Rejects when sbx fails or `signal` aborts.
  // `kits`: every kit of the agent when missing, none when empty, which an existing sandbox needs: sbx may refuse to resolve them again.
  prepare(request: { agent: string; projectPath: string; name: string; clone?: boolean; kits?: readonly string[] }, progress?: PrepareProgress): Promise<void>;
  // Runs `argv` in a prepared sandbox, on plain pipes, from the project directory.
  streamCommand(request: { name: string; projectPath: string; argv: readonly string[] }): SessionCommand;
  // Both reject when sbx fails.
  stop(name: string): Promise<void>;
  remove(name: string): Promise<void>;
  // The network decisions sbx logged for one sandbox, cumulative. Rejects when sbx fails.
  policyLog(name: string): Promise<PolicyLog>;
  // Allows `host` (name[:port]) for this sandbox only, never globally. Rejects when sbx fails.
  allowHost(request: { name: string; host: string }): Promise<void>;
  // Re-attaches the agent of an existing sandbox.
  attachCommand(request: { name: string; agent: string }): SessionCommand;
}
