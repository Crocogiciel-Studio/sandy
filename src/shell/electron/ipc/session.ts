import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { randomUUID } from 'node:crypto';
import type {
  ActionResult,
  AttachSessionRequest,
  BlockedHostsResult,
  KitInfo,
  ListSandboxesResult,
  LiveSession,
  PrepareDropResult,
  StartSessionRequest,
  StartSessionResult,
} from '../../../contracts/api';
import type { AgentProtocol } from '../../../core/ports/agent-protocol';
import type { PrepareProgress, SandboxProvider } from '../../../core/ports/sandbox-provider';
import { CommandNotFoundError, type TerminalProvider } from '../../../core/ports/terminal-provider';
import { sandboxDropPath } from '../../../core/domain/dropped-file';
import { sessionName } from '../../../core/domain/session-name';
import { allowBlockedHost, listBlockedHosts } from '../../../core/use-cases/blocked-hosts';
import { attachSession } from '../../../core/use-cases/attach-session';
import { dropFiles } from '../../../core/use-cases/drop-files';
import { removeSandbox, stopSandbox } from '../../../core/use-cases/manage-sandbox';
import { startSession, type OpenedSession } from '../../../core/use-cases/start-session';
import { ignoreHost, isHostIgnored } from '../../../core/domain/preferences';
import { isSessionView, type SessionView } from '../../../core/domain/feed';
import { isWorkspaceMode, type WorkspaceMode } from '../../../core/domain/workspace-mode';
import type { FeedRegistry } from './feed';
import type { PreferencesHolder } from './preferences';
import { isSize } from './terminal';

const IMAGE_EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

// A view the renderer asked for: missing means terminal, anything else is refused.
const viewOf = (value: unknown): SessionView | undefined => (value === undefined ? 'terminal' : isSessionView(value) ? value : undefined);
// Same for the workspace mode: missing means mounted.
const workspaceOf = (value: unknown): WorkspaceMode | undefined => (value === undefined ? 'mounted' : isWorkspaceMode(value) ? value : undefined);

export function registerSessionIpc(deps: {
  sandbox: SandboxProvider;
  terminal: TerminalProvider;
  protocols: readonly AgentProtocol[];
  feed: FeedRegistry;
  preferences: PreferencesHolder;
  // Keeps a trace of each formatted launch, to find out where one got stuck.
  traceLaunch: (line: string) => void;
}): void {
  const sessions = new Map<string, { sandboxName: string; projectPath: string; startedAt: number; allowedHosts: Set<string> }>();
  deps.terminal.onExit((id) => sessions.delete(id));

  // Records a session this process opened; a formatted one hands its codec to the feed.
  const track = ({ id, feed }: OpenedSession, agent: string, sandboxName: string, projectPath: string, resumeId?: string): void => {
    sessions.set(id, { sandboxName, projectPath, startedAt: Date.now(), allowedHosts: new Set() });
    if (feed) deps.feed.adopt(id, { agent, sandboxName, projectPath, ...(resumeId ? { resumeId } : {}) }, feed.codec, feed.events);
  };

  const launches = new Map<string, AbortController>();
  ipcMain.on('session:cancel-launch', (_event, launchId: unknown) => {
    if (typeof launchId === 'string') launches.get(launchId)?.abort();
  });

  // Runs a launch the renderer can follow and cancel by its id; every step goes to the trace.
  async function followed<T extends OpenedSession>(event: IpcMainInvokeEvent, launchId: unknown, label: string, run: (progress: PrepareProgress) => Promise<T>): Promise<T> {
    // Terminal launches show sbx's output themselves.
    if (typeof launchId !== 'string') return run({});
    const controller = new AbortController();
    launches.set(launchId, controller);
    const trace = (line: string): void => deps.traceLaunch(`[${launchId.slice(0, 8)}] ${line}`);
    trace(`launching ${label}`);
    try {
      const opened = await run({
        signal: controller.signal,
        onOutput: (line) => {
          trace(line);
          if (!event.sender.isDestroyed()) event.sender.send('session:launch-output', launchId, line);
        },
      });
      trace('sandbox ready, agent started');
      return opened;
    } catch (error) {
      trace(controller.signal.aborted ? 'cancelled' : `failed: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    } finally {
      launches.delete(launchId);
    }
  }

  ipcMain.handle('session:pick-project', async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const options = { properties: ['openDirectory' as const] };
    const result = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options));
    return result.canceled ? undefined : result.filePaths[0];
  });

  // The host keeps sessions across app restarts: rebuild what this process knows about them from their metadata.
  // Sessions without it (the sign-in terminal) are not agent sessions.
  ipcMain.handle('session:list-live', async (): Promise<LiveSession[]> => {
    const live: LiveSession[] = [];
    for (const { id, kind, meta, startedAt } of await deps.terminal.list()) {
      const { sandboxName, projectPath, agent } = meta;
      if (!sandboxName || !projectPath || !agent) continue;
      if (!sessions.has(id)) sessions.set(id, { sandboxName, projectPath, startedAt, allowedHosts: new Set() });
      live.push({ id, agent, projectPath, view: kind === 'pipe' ? 'formatted' : 'terminal' });
    }
    return live;
  });

  ipcMain.handle('session:list-agents', () => [...deps.sandbox.listAgents()]);

  ipcMain.handle('session:list-kits', (_event, agent: unknown): KitInfo[] => (typeof agent === 'string' ? [...deps.sandbox.listKits(agent)] : []));

  // Missing means every kit of the agent.
  const areKits = (value: unknown, agent: string): value is string[] | undefined =>
    value === undefined || (Array.isArray(value) && value.every((id) => deps.sandbox.listKits(agent).some((kit) => kit.id === id)));

  ipcMain.handle('session:formatted-agents', () => deps.sandbox.listAgents().filter((agent) => deps.protocols.some((one) => one.agent === agent)));

  ipcMain.handle('session:start', async (event, request: StartSessionRequest): Promise<StartSessionResult> => {
    const { agent, projectPath, cols, rows, kits } = request;
    const view = viewOf(request.view);
    const workspace = workspaceOf(request.workspace);
    if (!deps.sandbox.listAgents().includes(agent) || !isProjectDirectory(projectPath) || !isSize(cols) || !isSize(rows) || !view || !workspace || !areKits(kits, agent)) {
      return { ok: false, message: 'Invalid session request.' };
    }
    try {
      // Every launch is a new sandbox: re-attaching an existing one is "new session" on its row.
      const suffix = randomUUID().slice(0, 6);
      const opened = await followed(event, request.launchId, `${agent} on ${projectPath}`, (progress) =>
        startSession({ ...deps, progress }, { agent, projectPath, cols, rows, view, workspace, kits, suffix }),
      );
      track(opened, agent, sessionName(agent, projectPath, suffix), projectPath);
      return { ok: true, id: opened.id };
    } catch (error) {
      if (error instanceof CommandNotFoundError) return { ok: false, message: `${error.command} is not installed.` };
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle('session:list-sandboxes', async (): Promise<ListSandboxesResult> => {
    try {
      return { ok: true, sandboxes: await deps.sandbox.list() };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  });

  // sbx acts first: if it fails nothing is lost. On success, sessions it did not already end are closed,
  // so their tabs report the exit instead of a dead PTY (closing an already-ended terminal is a no-op).
  const manage = (act: (sandbox: SandboxProvider, name: string) => Promise<void>) =>
    async (_event: unknown, name: unknown): Promise<ActionResult> => {
      if (typeof name !== 'string') return { ok: false, message: 'Invalid request.' };
      try {
        await act(deps.sandbox, name);
        for (const [id, session] of sessions) if (session.sandboxName === name) deps.terminal.close(id);
        return { ok: true };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) };
      }
    };
  ipcMain.handle('session:stop-sandbox', manage(stopSandbox));
  ipcMain.handle('session:remove-sandbox', manage(removeSandbox));

  ipcMain.handle('session:attach', async (event, request: AttachSessionRequest): Promise<StartSessionResult> => {
    const { name, cols, rows } = request;
    const view = viewOf(request.view);
    if (typeof name !== 'string' || !isSize(cols) || !isSize(rows) || !view) return { ok: false, message: 'Invalid session request.' };
    try {
      // Without a known conversation, the formatted view starts a new one.
      const resumeId = view === 'formatted' ? deps.feed.conversationOf(name) : undefined;
      const opened = await followed(event, request.launchId, `sandbox ${name}`, (progress) =>
        attachSession({ ...deps, progress }, { name, cols, rows, view, ...(resumeId ? { resumeId } : {}) }),
      );
      track(opened, opened.sandbox.agent, opened.sandbox.name, opened.sandbox.workspaces[0] ?? '', resumeId);
      return { ok: true, id: opened.id };
    } catch (error) {
      if (error instanceof CommandNotFoundError) return { ok: false, message: `${error.command} is not installed.` };
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  });

  // The sandbox comes from the session, never from the renderer; only hosts sbx blocks right now can be allowed.
  ipcMain.handle('session:blocked-hosts', async (_event, id: unknown): Promise<BlockedHostsResult> => {
    const session = typeof id === 'string' ? sessions.get(id) : undefined;
    if (!session) return { ok: false, message: 'Invalid request.' };
    try {
      const hosts = await listBlockedHosts(deps.sandbox, session.sandboxName, session.startedAt, session.allowedHosts);
      const preferences = deps.preferences.get();
      return { ok: true, hosts: hosts.filter((host) => !isHostIgnored(preferences, session.sandboxName, host)) };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle('session:allow-host', async (_event, id: unknown, host: unknown): Promise<ActionResult> => {
    const session = typeof id === 'string' ? sessions.get(id) : undefined;
    if (!session || typeof host !== 'string') return { ok: false, message: 'Invalid request.' };
    try {
      await allowBlockedHost(deps.sandbox, { name: session.sandboxName, host, since: session.startedAt, allowed: session.allowedHosts });
      session.allowedHosts.add(host);
      return { ok: true };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  });

  // Only silences the banner: the host stays blocked in sbx. Any host string is accepted, since ignoring grants nothing.
  ipcMain.handle('session:ignore-host', (_event, id: unknown, host: unknown): ActionResult => {
    const session = typeof id === 'string' ? sessions.get(id) : undefined;
    if (!session || typeof host !== 'string' || host === '') return { ok: false, message: 'Invalid request.' };
    try {
      deps.preferences.update((preferences) => ignoreHost(preferences, session.sandboxName, host));
      return { ok: true };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle('session:prepare-drop', async (_event, id: unknown, hostPaths: unknown): Promise<PrepareDropResult> => {
    const session = typeof id === 'string' ? sessions.get(id) : undefined;
    if (!session || !Array.isArray(hostPaths) || !hostPaths.every(isAbsolutePath)) {
      return { ok: false, message: 'Invalid drop.' };
    }
    if (!hostPaths.every(isFile)) return { ok: false, message: 'Only files can be dropped, not folders.' };
    try {
      return { ok: true, paths: await dropFiles({ sandbox: deps.sandbox, uniqueId: randomUUID }, { ...session, paths: hostPaths }) };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle('session:paste-image', async (_event, id: unknown, image: unknown, mimeType: unknown): Promise<PrepareDropResult> => {
    const session = typeof id === 'string' ? sessions.get(id) : undefined;
    const extension = typeof mimeType === 'string' ? IMAGE_EXTENSIONS[mimeType] : undefined;
    if (!session || !extension || !(image instanceof ArrayBuffer) || image.byteLength === 0) {
      return { ok: false, message: 'Invalid image.' };
    }
    if (image.byteLength > MAX_IMAGE_BYTES) return { ok: false, message: 'Image too large (20 MB maximum).' };
    // sbx cp needs a file: stage the image in a private temp dir, copy it, then remove it.
    const dir = mkdtempSync(join(tmpdir(), 'sandy-paste-'));
    try {
      const file = join(dir, `screenshot.${extension}`);
      writeFileSync(file, Buffer.from(image));
      // Always copied, even if the project contains the temp dir: the staged file is deleted below.
      const sandboxPath = sandboxDropPath(randomUUID(), file);
      await deps.sandbox.copyIn({ sandboxName: session.sandboxName, hostPath: file, sandboxPath });
      return { ok: true, paths: [sandboxPath] };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function isAbsolutePath(value: unknown): value is string {
  return typeof value === 'string' && isAbsolute(value);
}

// An absolute existing directory also rules out a value that `sbx` would parse as an option.
function isProjectDirectory(value: unknown): value is string {
  if (typeof value !== 'string' || !isAbsolute(value)) return false;
  try {
    return statSync(value).isDirectory();
  } catch {
    return false;
  }
}
