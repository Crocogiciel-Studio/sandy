---
objective: "A new sandbox runs on the mounted project folder or on a private Git clone, as chosen in the launch form, with a default in Settings."
status: implemented
---

# Plan: clone mode when creating a sandbox

Source: [`spec.md`](./spec.md), GitHub issue #116

## Phases

| #   | Phase        | File                         | Depends on |
| --- | ------------ | ---------------------------- | ---------- |
| 1   | Create, recognise and feed a cloned sandbox | [`phase-1.md`](./phase-1.md) | none |
| 2   | Choose the mode in the interface | [`phase-2.md`](./phase-2.md) | 1 |

## External sources

| URL   | What it settled   |
| ----- | ----------------- |
| https://docs.docker.com/reference/cli/sbx/run/ | `--clone` is a flag of `sbx run`, set at creation, a no-op when re-attaching |
| https://docs.docker.com/sandboxes-cli/workflows/git/ | needs a Git repository, refused in a secondary worktree; `sandbox-<name>` remote added to the host repository, removed by `sbx rm`; removal drops the clone |
| https://github.com/docker/sbx-releases/releases | `--clone` exists since v0.31.0 (sandy requires 0.57.0); since v0.54.0 port 9418 no longer reveals a clone, the remote still does |

## Impact

| Category | Verdict and evidence | Handled in |
| -------- | -------------------- | ---------- |
| Runtime | observed in a cloned sandbox: `/run/sandbox/source` is a read-only mount, the clone is at the project's own absolute path, an untracked host file is absent from it. Flags checked in the v0.57.0 binary's `--help`. Creation, `run -d` on an existing clone and a project that is a subfolder of its repository: unverified, no signed-in `sbx` here, tested on the user's Mac | 1 |
| Regression | medium: launch arguments and drops are covered by existing tests, which must pass unchanged for mounted sandboxes | 1 |
| Architecture | none: one flag, one field and one method on the existing `SandboxProvider` port | 1 |
| Documentation | `architecture.md` says the workspace is always mounted at the same path; `design.md` lists the form and the settings; `project-brief.md` defines a drop | 2 |

## Rules

| Rule   | Why it applies |
| ------ | -------------- |
| `architecture.md`: `src/core` imports neither Node nor `sbx`; `sbx` is the only source of truth | the mode is read from what `sbx` wrote, never stored |
| `design.md`: English, theme tokens, classes in `app.css` | the form and settings change |
| `coding-assertions.md` and `CONTRIBUTING.md`: typecheck, lint, test, build | required before the pull request |

## Decisions

| Decision   | Why   |
| ---------- | ----- |
| Recognise a clone by the `sandbox-<name>` remote in the host repository's `.git/config`, read as a file | `sbx ls --json` is not known to expose the mode; `sbx` writes and removes this entry itself; running `git` could open the developer tools installer on macOS |
| For a project file dropped on a clone, use its path if it exists there, else copy it | the agent should edit its own clone, but ignored or uncommitted files are not in it |
| Branch on top of `feat/108-formatted-session-view` | both change the launch form, the preferences and the formatted launch |
