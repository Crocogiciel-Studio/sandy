---
status: pending
---

# Instruction: Kits for Claude and Codex

## Architecture projection

```txt
.
├── kits/
│   ├── aidd/
│   │   └── aidd.yaml ✏️
│   └── playwright/
│       ├── playwright.dockerfile ✏️
│       └── playwright.yaml ✏️
└── src/
    ├── adapters/
    │   └── sandbox/
    │       └── sbx/
    │           ├── kits.ts ✅
    │           ├── kits.test.ts ✅
    │           ├── sbx-sandbox-provider.ts ✏️
    │           └── sbx-sandbox-provider.test.ts ✏️
    ├── core/
    │   ├── ports/
    │   │   └── sandbox-provider.ts ✏️
    │   └── use-cases/
    │       ├── attach-session.test.ts ✏️
    │       ├── blocked-hosts.test.ts ✏️
    │       ├── drop-files.test.ts ✏️
    │       ├── manage-sandbox.test.ts ✏️
    │       ├── start-session.ts ✏️
    │       └── start-session.test.ts ✏️
    └── shell/
        └── electron/
            └── main.ts ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | provider built with a kits directory | ready | system |
| Happy path   | start Claude, then Codex, without a kit list | `--kit` for each kit of that agent, in both views | system |
| Edge case    | only `aidd` asked | `node` comes with it, before it | system |
| Edge case    | empty list, or an agent without kits | no `--kit` | system |
| Edge case    | unknown kit, or `statusline` for Codex | refused, nothing run | system |

## Tasks to do

### `1)` Make the AIDD kit work for Claude and Codex

> One v3 kit, installed through the `aidd` CLI for the agent found in the sandbox

1. Replace `requires: claude` by `integrates: ["claude", "codex"]`; keep `node`, `git`, `jq` required.
2. Install hook: detect `claude` or `codex` on PATH, fail with a clear message when neither is there, run one `aidd setup --global` naming the seven plugins installed today, with `NODE_USE_ENV_PROXY=1`.
3. Allow the hosts observed, plus the ones GitHub redirects archives to.
4. Keep the managed settings copy for Claude only; write no Claude file in a Codex sandbox.
5. Make the agent context true for both agents.

### `2)` Check the other shared kits on the Codex image

> `node`, `playwright`, `network` must not assume Claude

1. Reword what names Claude only; launch Chromium on the Codex image, once by hand: the recipe keeps checking it on the Claude image, which shares its Debian base, and its comments say so.

### `3)` Give each agent its kits

> The adapter knows the kits, the use case passes the choice

1. `kits.ts`: catalog (id, label, hint, agents, required kits), kits of an agent, and resolution of a choice (missing means all, dependencies added first, unknown refused).
2. Port: `listKits(agent)`, and `kits?` on `sessionCommand` and `prepare`.
3. Pass `kits` through `startSession`; re-attaching passes none.
4. `main.ts`: hand the provider the bundled kits directory instead of the Claude list.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1 | the kit builds; its install command, run in each real image after the agent's own install hook, leaves the seven plugins enabled and Codex's own settings intact |
| 2 | Chromium launches in the Codex image with the kit's library list |
| 3 | the scenarios above pass; Claude's arguments are unchanged by default |
