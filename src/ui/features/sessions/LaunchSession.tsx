import { useEffect, useState } from 'react';
import type { SessionView } from '../../../contracts/api';
import { VIEWS } from './session-views';

export interface LaunchRequest {
  agent: string;
  projectPath: string;
  view: SessionView;
}

export function LaunchSession({
  onLaunch,
  error,
  initialProjectPath = '',
}: {
  onLaunch: (request: LaunchRequest) => Promise<void>;
  error?: string;
  initialProjectPath?: string;
}) {
  const { session, preferences } = window.sandy;
  const [agents, setAgents] = useState<string[]>([]);
  const [formatted, setFormatted] = useState<string[]>([]);
  const [agent, setAgent] = useState('');
  const [view, setView] = useState<SessionView>('terminal');
  const [projectPath, setProjectPath] = useState(initialProjectPath);
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    void session.listAgents().then((list) => {
      setAgents(list);
      setAgent((current) => current || (list[0] ?? ''));
    });
    void session.formattedAgents().then(setFormatted, () => undefined);
    void preferences.get().then((saved) => setView(saved.defaultView), () => undefined);
  }, [session, preferences]);

  const canFormat = formatted.includes(agent);

  async function pickProject(): Promise<void> {
    const path = await session.pickProject();
    if (path) setProjectPath(path);
  }

  async function launch(): Promise<void> {
    setLaunching(true);
    try {
      await onLaunch({ agent, projectPath, view: canFormat ? view : 'terminal' });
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
      {canFormat && (
        <>
          <span id="view-label">View</span>
          <div className="launch-views" role="radiogroup" aria-labelledby="view-label">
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
        {launching ? 'Preparing sandbox…' : 'Launch'}
      </button>
      {launching && <p className="quiet launch-hint">Creating or starting the sandbox can take a few minutes.</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </form>
  );
}
