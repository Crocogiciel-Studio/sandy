---
status: pending
---

# Instruction: Docs et vérifications

## Architecture projection

```txt
.
└── aidd_docs/
    └── memory/
        ├── architecture.md ✏️
        ├── codebase-map.md ✏️
        ├── design.md ✏️
        ├── desktop.md ✏️
        └── project-brief.md ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Happy path | relire chaque doc contre le code livré | aucune affirmation contredite par le code | system |
| Happy path | lancer les vérifications | `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` passent | cli |

## Tasks to do

### `1)` Mémoire projet

> La mémoire dit ce qui a changé.

1. `architecture.md` : sessions à tubes du `pty-host`, port `AgentProtocol`, décision `sbx exec -i`.
2. `codebase-map.md` : `adapters/agent-protocol`, `ui/features/feed`.
3. `design.md` : vue formatée, demandes épinglées, domaine bloqué en carte.
4. `desktop.md` : survie et restauration d'une session formatée.
5. `project-brief.md` : terme « vue formatée ».

### `2)` Vérifications

> Les vérifications du projet passent.

1. `pnpm typecheck`, `pnpm lint` (avant commit), `pnpm test`, `pnpm build` (avant push).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | chaque doc modifiée décrit le comportement livré |
| 2 | les quatre commandes sortent en 0 |
