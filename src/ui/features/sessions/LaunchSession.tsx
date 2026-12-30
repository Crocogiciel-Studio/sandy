import { useEffect, useState } from 'react';
import type { KitInfo, SessionView, WorkspaceMode } from '../../../contracts/api';
import { kitRows, requestedKits, toggleKit } from './kit-choice';
import { VIEWS } from './session-views';
import { WORKSPACE_MODES } from './workspace-modes';

export interface LaunchRequest {
  agent: string;
  projectPath: string;
  view: SessionView;
  workspace: WorkspaceMode;
  kits: string[];
  // What `kits` leaves out, whatever the agent: brings the same choice back in the form.
  untickedKits: string[];
}

// What the form starts with, over its defaults.
export type LaunchPreset = Partial<Pick<LaunchRequest, 'agent' | 'projectPath' | 'view' | 'workspace' | 'untickedKits'>>;

export function LaunchSession({
  onLaunch,
  error,
  preset,
}: {
  onLaunch: (request: LaunchRequest) => Promise<void>;
  error?: string;
  preset: LaunchPreset;
}) {
  const { session, preferences } = window.sandy;
  const [agents, setAgents] = useState<string[]>([]);
  const [formatted, setFormatted] = useState<string[]>([]);
  const [agent, setAgent] = useState(preset.agent ?? '');
  const [view, setView] = useState<SessionView>(preset.view ?? 'terminal');
  const [workspace, setWorkspace] = useState<WorkspaceMode>(preset.workspace ?? 'mounted');
  const [projectPath, setProjectPath] = useState(preset.projectPath ?? '');
  const [kitsByAgent, setKitsByAgent] = useState<Readonly<Record<string, KitInfo[]>>>({});
  const [untickedKits, setUntickedKits] = useState(preset.untickedKits ?? []);
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    void session.listAgents().then((list) => {
      setAgents(list);
      setAgent((current) => current || (list[0] ?? ''));
    });
    void session.formattedAgents().then(setFormatted, () => undefined);
    void preferences.get().then(
      (saved) => {
        if (!preset.view) setView(saved.defaultView);
        if (!preset.workspace) setWorkspace(saved.defaultWorkspace);
      },
      () => undefined,
    );
  }, [session, preferences, preset.view, preset.workspace]);

  useEffect(() => {
    if (agent) void session.listKits(agent).then((kits) => setKitsByAgent((all) => ({ ...all, [agent]: kits })));
  }, [session, agent]);

  const canFormat = formatted.includes(agent);
  // Undefined until the kits of this agent are known.
  const kits = kitsByAgent[agent] && kitRows(kitsByAgent[agent], untickedKits);

  async function pickProject(): Promise<void> {
    const path = await session.pickProject();
    if (path) setProjectPath(path);
  }

  async function launch(): Promise<void> {
    if (!kits) return;
    setLaunching(true);
    try {
      await onLaunch({ agent, projectPath, view: canFormat ? view : 'terminal', workspace, kits: requestedKits(kits), untickedKits });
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
      {kits && kits.length > 0 && (
        <>
          <span id="kits-label" className="launch-kits-label">
            Kits
          </span>
          <div className="launch-kits" role="group" aria-labelledby="kits-label">
            {kits.map(({ id, label, hint, ticked, neededBy }) => (
              <label key={id}>
                <input type="checkbox" checked={ticked} disabled={neededBy.length > 0} onChange={() => setUntickedKits((all) => toggleKit(all, id))} />
                <span>{label}</span>
                <span className="quiet">{neededBy.length > 0 ? `Needed by ${neededBy.join(' and ')}.` : hint}</span>
              </label>
            ))}
          </div>
        </>
      )}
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
      <button type="submit" className="primary" disabled={!projectPath || !kits || launching}>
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
