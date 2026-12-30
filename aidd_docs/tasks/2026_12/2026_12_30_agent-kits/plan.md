---
objective: "A new Claude or Codex sandbox embeds the kits ticked in the launch form, all of them by default."
status: in-progress
---

# Plan: kits per agent, chosen when creating a sandbox

Source: [`spec.md`](./spec.md), GitHub issue #121

## Phases

| #   | Phase        | File                         | Depends on |
| --- | ------------ | ---------------------------- | ---------- |
| 1   | Kits for Claude and Codex | [`phase-1.md`](./phase-1.md) | none |
| 2   | Choose the kits in the launch form | [`phase-2.md`](./phase-2.md) | 1 |

## External sources

| URL   | What it settled   |
| ----- | ----------------- |
| https://github.com/docker/sandbox-kit-spec/blob/main/docs/spec/SPEC-v3.md | §5.3: a met `integrates` entry orders like `requires`, an absent provider is fine; an unmet `requires` fails creation; two kits providing the same name fail |
| https://github.com/ai-driven-dev/framework/blob/main/cli/README.md | `aidd setup --global --ide claude` or `codex` installs through the agent's own CLI; `--plugins` takes `recommended` or names, not both |

## Impact

| Category | Verdict and evidence | Handled in |
| -------- | -------------------- | ---------- |
| Runtime | observed in containers of `docker.io/sbx/codex:latest` and `claude:latest` (both Debian 13, neither provides node): `npx -y @ai-driven-dev/cli@5 setup --global --source remote` installs and enables the plugins for both agents; hosts contacted: `registry.npmjs.org`, `api.github.com`; Node's `fetch` ignores the proxy without `NODE_USE_ENV_PROXY=1`; Playwright's system libraries install on the Codex image. The published Codex kit rewrites `~/.codex/config.toml` in its install hook, so AIDD must run after it; its startup hook only appends to that file. The published Codex kit provides `git`, `jq` and `apt-get`, which our kits require. Unverified: composition by a real, signed-in `sbx`, listed in the pull request as a check on the user's Mac: `codex plugin list` in a Codex sandbox made by `sbx` shows the seven plugins enabled | 1, 2 |
| Regression | medium: launch arguments of Claude and of the other agents are covered by the adapter tests | 1 |
| Architecture | none: one method and one optional field on the existing `SandboxProvider` port | 1 |
| Documentation | `architecture.md` speaks of the kits of Claude sandboxes; `design.md` lists the launch form | 2 |

## Rules

| Rule   | Why it applies |
| ------ | -------------- |
| `architecture.md`: `src/core` imports neither Node nor `sbx`; the renderer imports only contracts | the kit list crosses core, adapter, IPC and UI |
| `design.md`: English, theme tokens, classes in `app.css` | the form changes |
| `coding-assertions.md`: typecheck, lint, test, build | required before the pull request |

## Decisions

| Decision   | Why   |
| ---------- | ----- |
| One `aidd` kit with `integrates: ["claude", "codex"]` that detects the agent, not one kit per agent | `integrates` gives the install order without failing when the agent is absent |
| The kit catalog lives in the `sbx` adapter, the shell resolves the directories | kits are an `sbx` notion |
| `kits` missing means all kits of the agent, an empty list means none | default asked by the user; existing callers keep working |
| Name the seven AIDD plugins in one `aidd setup` call | `recommended` leaves `aidd-ui` out, and a second call doubles the time and the unauthenticated GitHub API requests |
