---
objective: "A beginner opens a guide beside their session, picks what they want to do, and gets the AIDD commands in order, to copy or insert without sending."
status: implemented
---

# Plan: AIDD guide beside the session

Source: [`spec.md`](./spec.md), GitHub issue #125

## Phases

| #   | Phase        | File                         | Depends on |
| --- | ------------ | ---------------------------- | ---------- |
| 1   | Read the guide and copy its commands | [`phase-1.md`](./phase-1.md) | none |
| 2   | Insert a command into the session | [`phase-2.md`](./phase-2.md) | 1 |

## External sources

| URL   | What it settled   |
| ----- | ----------------- |
| https://github.com/openai/codex/blob/main/codex-rs/ext/skills/src/loader/namespace.rs | a plugin's skill is named `plugin:skill` in Codex, so it is asked by `$aidd-dev:01-plan`; a bare `$01-plan` does not match |

## Impact

| Category | Verdict and evidence | Handled in |
| -------- | -------------------- | ---------- |
| Runtime | the skill names come from the installed AIDD plugins (aidd-context 2.13.0, aidd-refine 3.4.0, aidd-pm 2.8.0, aidd-dev 2.10.0, aidd-vcs 2.6.0, aidd-orchestrator 2.5.1): observed. The Codex names are read in Codex's source, unverified against a signed-in Codex. The kit installs the latest plugins, so a skill renamed upstream makes the guide stale: the formatted view detects it, the terminal cannot. To check on the user's machine, listed in the pull request: a pasted `$aidd-dev:01-plan` triggers the skill in a signed-in Codex. `sbx` is not installed here: the browser scenarios need a fake one, made in phase 1 outside the repository | 1, 2 |
| Regression | low: `App.tsx` and `Composer.tsx` have no tests of their own; the draft rule is a pure tested function, the rest is walked in the built app with a fake `sbx` | 1, 2 |
| Architecture | none: UI only, no new IPC, port or preference | none |
| Documentation | `design.md` lists the layout and the composer, `codebase-map.md` the UI features, `navigation.md` the screens | 2 |

## Rules

| Rule   | Why it applies |
| ------ | -------------- |
| `design.md`: English, sentence case, theme tokens, classes in `app.css`, no cards or gradients, `--isolated` and `--attention` never decorative | new panel |
| `design.md`: the composer's command list comes from the agent, never from sandy | the guide stays apart from that list and checks its commands against it |
| `coding-assertions.md`: typecheck, lint, test, build | required before the push |

## Decisions

| Decision   | Why   |
| ---------- | ----- |
| A panel beside the current view, not a page | the user reads a step while the agent works; a page would hide the session |
| Insert stays available in a terminal whose state is unknown | Codex has no state hooks; Copy only there would remove the feature for it, and dropping a file already pastes under the same condition |
| Static content shipped in `src/ui`, not read from the sandbox | works without a session; reading the project's state is already `aidd-context:00-onboard`'s job |
