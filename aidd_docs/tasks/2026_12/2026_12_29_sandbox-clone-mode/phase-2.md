---
status: done
---

# Instruction: choose the mode in the interface

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── aidd_docs/
│   └── memory/
│       ├── architecture.md ✏️
│       ├── design.md ✏️
│       └── project-brief.md ✏️
└── src/
    └── ui/
        ├── app/
        │   ├── App.tsx ✏️
        │   └── app.css ✏️
        └── features/
            ├── sessions/
            │   ├── LaunchSession.tsx ✏️
            │   ├── ProjectPage.tsx ✏️
            │   ├── delete-warning.test.ts ✅
            │   ├── delete-warning.ts ✅
            │   ├── use-sandboxes.ts ✏️
            │   └── workspace-modes.ts ✅
            └── settings/
                └── SettingsPage.tsx ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | open « New sandbox » with no saved default | « Mounted » is selected | browser |
| Happy path | set « Cloned » in Settings, reopen the form | « Cloned » is selected | browser |
| Happy path | launch with « Cloned » | the start request carries `cloned` in both views | browser |
| Edge case  | launch « Cloned » on a folder that is not a Git repository | the error of `sbx` is shown, no mounted sandbox | browser |
| Edge case  | delete a cloned, then a mounted sandbox | the warning about lost commits, then the current message | browser |

## Wireframe

```txt
┌ New sandbox ─────────────────────────────┐
│ (1) Project    [ /Users/me/app ] [Choose]│
│     Agent      [ claude          ▾ ]     │
│ (2) Workspace  (•) Mounted  ( ) Cloned   │
│                Works in your folder.     │
│ (3) View       (•) Terminal ( ) Formatted│
│                [ Launch ]                │
└──────────────────────────────────────────┘

1. Project and agent, unchanged
2. New: workspace mode, with the hint of the selected one
3. View, unchanged, only for agents with a formatted view
```

## Tasks to do

### `1)` Launch form and Settings

> One choice, one default.

1. Create `workspace-modes.ts` like `session-views.ts`: Mounted « The agent works directly in your folder. », Cloned « The agent works on a private Git clone, without your uncommitted changes. Push or fetch its commits to keep them. »
2. In `LaunchSession.tsx`, add the « Workspace » radio group with the hint of the selected mode, preset from the preference; carry it in `LaunchRequest`.
3. In `App.tsx`, send it in both start requests.
4. In `SettingsPage.tsx`, add a « Workspace » section after « Session view », stating it applies to new sandboxes only.

### `2)` Cloned sandboxes on the project page

> Visible, and never deleted without knowing what is lost.

1. Show « cloned » next to the agent in `ProjectPage.tsx`.
2. Put the confirmation text in `delete-warning.ts` and add, for a clone, that work neither pushed nor fetched, uncommitted changes included, will be lost.

### `3)` Document

> Keep the memory in sync.

1. `architecture.md`: the workspace gotcha covers both modes, how a clone is recognised, and what stays unverified.
2. `design.md`: the form, the setting, the « cloned » mark. `project-brief.md`: a drop in a clone.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | The form starts on the saved default and its choice reaches the start request in both views |
| 2 | Only cloned sandboxes carry the mark and the warning |
| 3 | The memory no longer says every workspace is mounted |
