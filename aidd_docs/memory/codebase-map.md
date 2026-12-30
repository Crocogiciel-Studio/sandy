# Codebase Map

```mermaid
flowchart TD
  ui[src/ui] --> contracts[src/contracts]
  shell[src/shell/electron] --> core[src/core]
  shell --> adapters[src/adapters]
  adapters --> core
  adapters --> ptyhost[src/pty-host]
```

## Areas

- `src/core` : domaine, ports et use cases. TS pur, aucune dépendance techno.
- `src/adapters` : une implémentation par port (`sandbox/sbx`, `terminal/node-pty`, `installer/sbx`, `agent-protocol/claude`, `agent-protocol/codex`, `updater/electron-updater`).
- `src/shell/electron` : point d'assemblage. Fenêtres, sécurité, injection des adapters dans les use cases, IPC et preload.
- `src/pty-host` : processus détaché qui fait tourner `node-pty` et garde l'écran de chaque session (xterm headless), ou le journal de lignes d'une session à tubes (`transcript.ts`), servi sur un socket. Il survit à l'app.
- `src/ui` : React, découpé par feature (`onboarding`, `sessions`, `terminal`, `feed`, `guide`, `update`, `preview`). `feed` est la vue formatée ; son réducteur `reduceFeed` vit dans `feed-state.ts` (seul usage), et les types du fil dupliqués dans `contracts` sont vérifiés égaux à ceux de `core` à la compilation. `guide` est le guide AIDD : contenu statique (`aidd-guide.ts`), à tenir à jour quand AIDD renomme un skill.
- `src/contracts` : types partagés de l'API IPC entre shell et UI.

## Entry points

- `src/shell/electron/main.ts` : process principal Electron.
