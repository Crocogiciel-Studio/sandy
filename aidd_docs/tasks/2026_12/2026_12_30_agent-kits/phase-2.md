---
status: pending
---

# Instruction: Choose the kits in the launch form

## Architecture projection

```txt
.
├── aidd_docs/
│   └── memory/
│       ├── architecture.md ✏️
│       └── design.md ✏️
└── src/
    ├── contracts/
    │   └── api.ts ✏️
    ├── shell/
    │   └── electron/
    │       ├── ipc/
    │       │   └── session.ts ✏️
    │       └── preload/
    │           └── index.ts ✏️
    └── ui/
        ├── app/
        │   ├── App.tsx ✏️
        │   └── app.css ✏️
        └── features/
            └── sessions/
                ├── LaunchSession.tsx ✏️
                ├── kit-choice.ts ✅
                └── kit-choice.test.ts ✅
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | open « New sandbox » | every kit of the agent ticked | browser |
| Happy path   | untick Playwright, launch | the request names the other kits | browser |
| Edge case    | AIDD ticked | Node is ticked and locked, and says which kits need it | browser |
| Edge case    | untick AIDD and Playwright | Node can be unticked | browser |
| Edge case    | switch to Codex, then to an agent without kits | no status line, then no kit choice at all | browser |
| Edge case    | a formatted Codex launch fails | Codex is still selected, with the same kits ticked | browser |
| Edge case    | malformed or unknown kits in the request | « Invalid session request. », no sandbox | api |

## Wireframe

```txt
┌─────────────────────────────────────────┐
│ New sandbox                              │
│ Project    [ /path            ] [Choose] │
│ Agent      [ claude          v]          │
│ Workspace  (•) Mounted  ( ) Cloned       │
│ (1) Kits   [x] AIDD         hint         │
│            [x] Playwright   hint         │
│            [x] Node.js      needed by …  │
│            [x] Network      hint         │
│            [x] Status line  hint         │
│ View       (•) Terminal ( ) Formatted    │
│ [ Launch ]                               │
└─────────────────────────────────────────┘
```

1. Kits: one checkbox per kit of the agent, with one quiet line on what it brings; hidden when the agent has none.

## Tasks to do

### `1)` Expose the kits to the renderer

> List them per agent and accept a choice at launch

1. `session.listKits(agent)` and `kits?: string[]` on `StartSessionRequest`; validate both in the IPC handler.

### `2)` Add the choice to the form

> Everything ticked by default

1. `kit-choice.ts`: pure logic for ticked, locked and requested kits; remember what is unticked, so switching agent keeps it.
2. Render the checkboxes; keep the agent and the choice across a failed formatted launch, like the workspace.
3. Never launch before the kits of the chosen agent are known.

### `3)` Update the project memory

> French, concise

1. `architecture.md`: kits per agent, why `integrates`, and the proxy variable; `design.md`: the form.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1 | an unknown kit is refused before `sbx` runs |
| 2 | each browser scenario above holds in the built app with a fake `sbx` |
| 3 | both files describe the behavior delivered |
