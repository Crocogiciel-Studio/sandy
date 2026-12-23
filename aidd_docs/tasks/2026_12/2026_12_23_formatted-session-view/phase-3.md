---
status: pending
---

# Instruction: Shell : démarrer, rattacher et piloter une session formatée

## Architecture projection

```txt
.
└── src/
    ├── contracts/
    │   └── api.ts ✏️
    ├── core/
    │   ├── domain/
    │   │   └── preferences.ts ✏️
    │   └── use-cases/
    │       ├── start-session.ts ✏️
    │       ├── start-session.test.ts ✏️
    │       └── attach-session.ts ✏️
    └── shell/
        └── electron/
            ├── main.ts ✏️
            ├── ipc/
            │   ├── feed.ts ✅
            │   ├── preferences.ts ✏️
            │   ├── session.ts ✏️
            │   └── terminal.ts ✏️
            └── preload/
                └── index.ts ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | faux `SandboxProvider`, faux `TerminalProvider`, faux `AgentProtocol` | dépendances en mémoire | system |
| Happy path | démarrer en vue formatée pour `claude` | `prepare` puis ouverture `pipe` avec `streamCommand`, méta `view: formatted` | system |
| Edge case | vue formatée demandée pour un agent sans protocole | ouverture en terminal comme aujourd'hui | system |
| Edge case | `prepare` échoue | aucune session ouverte, message d'erreur rendu | system |
| Happy path | rattacher une sandbox en vue formatée | `--resume <id>` quand sandy connaît la conversation de cette sandbox, sinon nouvelle conversation | system |
| Edge case | le renderer appelle `terminal:write` sur une session `pipe` | refusé, rien n'est écrit sur stdin | system |
| Edge case | préférences sans `defaultView` ou valeur inconnue | `terminal` | system |

## Tasks to do

### `1)` Use cases

> Démarrer et rattacher savent choisir la vue.

1. `start-session.ts`, `attach-session.ts` : paramètre `view` ; en `formatted` avec un protocole pour l'agent, `prepare` puis `open({ kind: 'pipe', … })` ; sinon chemin actuel. La méta porte `view`.
2. Tests unitaires avec faux adapters.

### `2)` Préférence

> La vue par défaut se règle dans Settings.

1. `preferences.ts` (domaine et contracts) : `defaultView: 'terminal' | 'formatted'`, défaut `terminal`, parsing tolérant.
2. `ipc/preferences.ts` : `preferences:set-default-view`.

### `3)` IPC du fil

> L'UI reçoit des événements typés et répond par des `Reply`.

1. `contracts/api.ts` : `SessionApi.formattedAgents(): Promise<string[]>` (agents avec un protocole) ; `FeedApi { attach(id): Promise<{ok, events}> ; send(id, reply): Promise<ActionResult> ; onEvents(listener(id, events)) ; onExit }`, types du fil miroirs de `core/domain/feed.ts` ; `StartSessionRequest`/`AttachSessionRequest` gagnent `view` ; `LiveSession` gagne `view`.
2. `ipc/feed.ts` : décode chaque ligne via le protocole de l'agent de la session, diffuse `feed:events` ; `feed:attach` décode l'historique ; `feed:send` valide la `Reply` reçue (forme, demande ouverte connue) puis écrit `encode(reply)`.
3. `ipc/session.ts` : `start`/`attach`/`list-live` passent `view` ; `session:formatted-agents` ; la conversation lue dans `system`/`init` est gardée par sandbox pour un `--resume` exact (retrouvée dans l'historique après un redémarrage) ; blocked hosts, drop et paste marchent par id comme avant.
4. `ipc/terminal.ts` : `terminal:write`, `terminal:resize` et `terminal:attach` refusent une session `pipe`, pour que seul `feed:send` (validé) écrive sur l'entrée de l'agent.
5. `main.ts` : registre des protocoles (`claude`) injecté ; `preload/index.ts` expose `feed`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | les scénarios du Test Scope passent dans `start-session.test.ts` |
| 2 | un `preferences.json` ancien se charge avec `defaultView: terminal` |
| 3 | `terminal:write` sur une session `pipe` n'écrit rien ; une `Reply` mal formée ou pour une demande inconnue est refusée sans rien écrire ; `pnpm typecheck` et `pnpm lint` passent |
