import type { SessionView } from '../domain/feed';
import type { SandboxInfo } from '../ports/sandbox-provider';
import { findSandbox } from './find-sandbox';
import { openAgentSession, type OpenedSession, type SessionDeps } from './start-session';

export interface AttachSession {
  name: string;
  cols: number;
  rows: number;
  view: SessionView;
  // The sandbox's last formatted conversation, continued instead of starting a new one.
  resumeId?: string;
}

// Re-attaches the agent of an existing sandbox in a new session.
// The sandbox comes from `sbx ls`, never from the caller, so its workspace is trusted.
export async function attachSession(
  deps: SessionDeps,
  { name, cols, rows, view, resumeId }: AttachSession,
): Promise<OpenedSession & { sandbox: SandboxInfo }> {
  const sandbox = await findSandbox(deps.sandbox, name);
  const projectPath = sandbox.workspaces[0];
  if (!projectPath) throw new Error(`Sandbox ${name} has no workspace.`);
  const { agent } = sandbox;
  const opened = await openAgentSession(deps, { agent, name, projectPath, cols, rows, view, kits: [], ...(resumeId ? { resumeId } : {}) }, () =>
    deps.sandbox.attachCommand({ name, agent }),
  );
  return { ...opened, sandbox };
}
