---
status: pending
---

# Instruction: Read the guide and copy its commands

## Architecture projection

```txt
.
└── src/
    └── ui/
        ├── app/
        │   ├── App.tsx ✏️
        │   └── app.css ✏️
        └── features/
            ├── guide/
            │   ├── GuidePanel.tsx ✅
            │   ├── aidd-guide.test.ts ✅
            │   └── aidd-guide.ts ✅
            └── sessions/
                ├── Sidebar.tsx ✏️
                ├── projects.test.ts ✏️
                └── session-state.ts ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | write a fake `sbx` outside the repository (version, diagnose, ls, run, exec; a terminal agent and a `stream-json` one able to list commands with and without AIDD, and to signal a permission), start the built app with it and one running session | the session is shown | browser |
| Happy path   | click « Guide » in the sidebar, then « Build a feature » | the panel opens beside the session, still visible; the SDLC command comes first, then the separate steps in order | browser |
| Happy path   | copy a command | the clipboard holds the exact command | browser |
| Edge case    | open the guide with no session | it reads, its commands are Claude's and copy | browser |
| Edge case    | show a Codex session | the commands start with `$` | browser |
| Edge case    | close and reopen the guide | the chosen situation is still shown | browser |
| Edge case    | use the panel with the keyboard only | every control is reached and works | browser |
| Teardown     | quit the app and remove its user data folder | nothing left running | system |

## Wireframe

```txt
┌──────────┬───────────────────────────┬──────────────────────┐
│ (1)      │ (2) Current view          │ (3) AIDD guide    [x]│
│ Sidebar  │  session, project page,   │ < All situations     │
│          │  settings or launch form  │ Build a feature      │
│          │                           │ (4) Step list        │
│          │                           │  1 what it does      │
│          │                           │    why               │
│          │                           │    /command   [Copy] │
│ Guide    │                           │    example request   │
│ Settings │                           │ (5) Good habits      │
└──────────┴───────────────────────────┴──────────────────────┘
```

1. Sidebar: « Guide » above « Settings », toggles the panel.
2. Current view: narrower, never replaced or unmounted.
3. Panel: starts on « What do you want to do? » with one row per situation; a picked one replaces the list, with a way back.
4. Steps: ordered; what, why, command, example.
5. Good habits: short reminders, on the situation list.

## Tasks to do

### `1)` Guide content

> Situations, steps and commands as typed data, free of React.

1. In `aidd-guide.ts`, describe the eight situations of the spec: title, one-line hint, steps (`what`, `why`, `skill`, optional `example`), and an optional second group « Or one step at a time » for the feature.
2. New project: `aidd-refine:01-brainstorm`, `aidd-context:01-bootstrap` (made for SaaS; writes the choice in `INSTALL.md`, no code), `aidd-vcs:00-repo-init`, `aidd-context:02-project-memory`, `aidd-context:13-access-check`, then build the first feature. Existing project: `aidd-context:02-project-memory`, `aidd-context:13-access-check`, then `aidd-context:11-explore`. Vague idea: `aidd-refine:01-brainstorm`, `aidd-pm:04-spec`, then the SDLC. Bug: `aidd-dev:08-debug` with a « reproduce and fix » example (it opens the pull request itself), then `aidd-dev:05-review`. Improve code: `aidd-dev:04-audit`, `aidd-dev:06-test`, `aidd-dev:07-refactor` with the audit report as its example. Ship: `aidd-dev:03-assert`, `aidd-dev:05-review`, `aidd-vcs:01-commit`, `aidd-vcs:02-pull-request`. Lost: `aidd-context:00-onboard`.
3. Feature: `aidd-orchestrator:01-sdlc`, saying that `interactive` first makes it pause for approval; then brainstorm, spec, plan, implement, assert, review, commit, pull request. The commit example is `push`: the pull request skill does not push.
4. Write the words for someone who has never used AIDD: no unexplained jargon. Add the spec's three good habits.
5. `commandFor(agent, skill)`: `$` for Codex, `/` otherwise.
6. Test the syntax per agent, that « Build a feature » starts with the SDLC, and that ids are unique. Compare once the skills named with the installed plugin folders.

### `2)` Panel

> Show the guide beside any view.

1. Give `SessionInfo` the `agent` it was opened with, set in `App.open`: `label` carries a number.
2. `GuidePanel.tsx`: an `aside` that stays mounted and is hidden when closed, so it keeps the situation; existing `CopyButton` for commands; focus moves to the new heading when the situation changes.
3. Toggle from the sidebar with `aria-expanded`; third grid column only while open.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1 | Every skill named exists in the installed plugins; commands read `/…` for Claude and `$…` for Codex |
| 2 | The guide opens and closes beside every view without unmounting a session, keeps its situation, and copies exact commands |
