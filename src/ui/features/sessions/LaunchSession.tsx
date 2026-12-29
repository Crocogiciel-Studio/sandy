import { useEffect, useState } from 'react';
import type { SessionView, WorkspaceMode } from '../../../contracts/api';
import { VIEWS } from './session-views';
import { WORKSPACE_MODES } from './workspace-modes';

export interface LaunchRequest {
  agent: string;
  projectPath: string;
  view: SessionView;
  workspace: WorkspaceMode;
}

export function LaunchSession({
  onLaunch,
  error,
  initialProjectPath = '',
  initialWorkspace,
}: {
  onLaunch: (request: LaunchRequest) => Promise<void>;
  error?: string;
  initialProjectPath?: string;
  // Kept over the saved default.
  initialWorkspace?: WorkspaceMode;
}) {
  const { session, preferences } = window.sandy;
  const [agents, setAgents] = useState<string[]>([]);
  const [formatted, setFormatted] = useState<string[]>([]);
  const [agent, setAgent] = useState('');
  const [view, setView] = useState<SessionView>('terminal');
  const [workspace, setWorkspace] = useState<WorkspaceMode>(initialWorkspace ?? 'mounted');
  const [projectPath, setProjectPath] = useState(initialProjectPath);
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    void session.listAgents().then((list) => {
      setAgents(list);
      setAgent((current) => current || (list[0] ?? ''));
    });
    void session.formattedAgents().then(setFormatted, () => undefined);
    void preferences.get().then(
      (saved) => {
        setView(saved.defaultView);
        if (!initialWorkspace) setWorkspace(saved.defaultWorkspace);
      },
      () => undefined,
    );
  }, [session, preferences, initialWorkspace]);

  const canFormat = formatted.includes(agent);

  async function pickProject(): Promise<void> {
    const path = await session.pickProject();
    if (path) setProjectPath(path);
  }

  async function launch(): Promise<void> {
    setLaunching(true);
    try {
      await onLaunch({ agent, projectPath, view: canFormat ? view : 'terminal', workspace });
    } finally {
      setLaunching(false);
    }
  }

  return (
    <form
      className="launch"
      onSubmit={(event) => {
        event.preventDefault();
        void launch();
      }}
    >
      <h1>New sandbox</h1>
      <label htmlFor="project">Project</label>
      <input id="project" value={projectPath} readOnly placeholder="No folder chosen" />
      <button type="button" onClick={() => void pickProject()}>
        Choose
      </button>
      <label htmlFor="agent">Agent</label>
      <select id="agent" value={agent} onChange={(event) => setAgent(event.target.value)}>
        {agents.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
      <span id="workspace-label">Workspace</span>
      <div className="launch-choices" role="radiogroup" aria-labelledby="workspace-label" aria-describedby="workspace-hint">
        {WORKSPACE_MODES.map(({ mode, label }) => (
          <label key={mode}>
            <input type="radio" name="workspace" checked={workspace === mode} onChange={() => setWorkspace(mode)} />
            {label}
          </label>
        ))}
      </div>
      <p id="workspace-hint" className="launch-hint quiet">
        {WORKSPACE_MODES.find(({ mode }) => mode === workspace)?.hint}
      </p>
      {canFormat && (
        <>
          <span id="view-label">View</span>
          <div className="launch-choices" role="radiogroup" aria-labelledby="view-label">
            {VIEWS.map((one) => (
              <label key={one.view}>
                <input type="radio" name="view" checked={view === one.view} onChange={() => setView(one.view)} />
                {one.label}
              </label>
            ))}
          </div>
        </>
      )}
      <button type="submit" className="primary" disabled={!projectPath || !agent || launching}>
        {launching ? 'Launching…' : 'Launch'}
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </form>
  );
}
