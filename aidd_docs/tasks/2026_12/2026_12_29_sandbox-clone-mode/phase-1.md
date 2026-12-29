---
status: pending
---

# Instruction: create, recognise and feed a cloned sandbox

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── src/
    ├── adapters/
    │   ├── preferences/
    │   │   └── json-file-preferences-store.test.ts ✏️
    │   └── sandbox/
    │       └── sbx/
    │           ├── clone-remote.test.ts ✅
    │           ├── clone-remote.ts ✅
    │           ├── sbx-sandbox-provider.test.ts ✏️
    │           └── sbx-sandbox-provider.ts ✏️
    ├── contracts/
    │   └── api.ts ✏️
    ├── core/
    │   ├── domain/
    │   │   ├── preferences.test.ts ✏️
    │   │   ├── preferences.ts ✏️
    │   │   └── workspace-mode.ts ✅
    │   ├── ports/
    │   │   └── sandbox-provider.ts ✏️
    │   └── use-cases/
    │       ├── attach-session.test.ts ✏️
    │       ├── blocked-hosts.test.ts ✏️
    │       ├── drop-files.test.ts ✏️
    │       ├── drop-files.ts ✏️
    │       ├── manage-sandbox.test.ts ✏️
    │       ├── start-session.test.ts ✏️
    │       └── start-session.ts ✏️
    └── shell/
        └── electron/
            ├── ipc/
            │   ├── preferences.ts ✏️
            │   └── session.ts ✏️
            └── preload/
                └── index.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | fake `sbx` runner, temporary folders with a `.git/config` | ready state | system |
| Happy path | start a cloned session, terminal then formatted | `sbx run` gets `--clone`, before the agent's `--` | cli |
| Happy path | list a sandbox whose repository holds its `sandbox-<name>` remote | it is reported as cloned | cli |
| Edge case  | start a mounted session, or re-attach any sandbox | no `--clone`, same arguments as before | cli |
| Edge case  | project in a subfolder of the repository | the remote is found in the parent's `.git` | cli |
| Edge case  | no repository, `.git` is a file, unreadable config, remote of a sandbox with a longer name | reported as not cloned, no error | cli |
| Edge case  | drop a project file on a clone: present, then absent | its path, then the path of a copy | system |
| Edge case  | unknown mode in a start request; unknown saved default | request refused; default is mounted | api |
| Teardown   | remove the temporary folders | baseline restored | system |

## Tasks to do

### `1)` Create with the chosen mode

> `--clone` reaches both launch paths, at creation only.

1. Create `workspace-mode.ts`: `WorkspaceMode = 'mounted' | 'cloned'` and `isWorkspaceMode`.
2. Add an optional `clone` to `sessionCommand` and `prepare` in the port, and `--clone` to their arguments in the adapter, before the kits.
3. Pass the mode through `StartSession` and `AgentSession` to `prepare` and `sessionCommand`; `attachSession` never sets it.
4. In `session:start`, accept an optional `workspace`, missing meaning mounted, and refuse any other value.

### `2)` Recognise a clone

> Read what `sbx` wrote in the host repository.

1. Create `clone-remote.ts`: from the workspace, walk up to the first `.git`, read its `config` if it is a folder, look for the exact `[remote "sandbox-<name>"]` section. Any failure means not cloned.
2. Add `cloned?: boolean` to `SandboxInfo`, set by `list()` when true, and to `SandboxSummary`.
3. Add `isCloned({ name, projectPath })` to the port, on the same function.

### `3)` Drop project files on a clone

> The path given to the agent always exists in the sandbox.

1. Add `fileExists({ sandboxName, path })` to the port: `sbx exec NAME test -e PATH`, false when it fails.
2. In `dropFiles`, check the mode only when a dropped file is inside the project; on a clone, copy the file when it does not exist there.

### `4)` Save the default

> A preference like the default view.

1. Add `defaultWorkspace` to `Preferences`, mounted by default, with parsing.
2. Add `preferences:set-default-workspace` to the IPC, the preload and the contract.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | A cloned launch passes `--clone` in both views; mounted launches and re-attaching keep their exact arguments |
| 2 | A sandbox is cloned only when its own remote is in the repository holding its workspace; no failure breaks the list |
| 3 | On a clone, a present file keeps its path and an absent one is copied; on a mounted project nothing is copied and `sbx` is not called |
| 4 | The default survives a restart; an unusable value reads as mounted |
