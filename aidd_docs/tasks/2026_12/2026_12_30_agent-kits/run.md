# Run: kits per agent, chosen when creating a sandbox

## Run 1

- Head: `108f471`
- Left: nothing was run against a signed-in `sbx`; to check on the user's Mac: `codex plugin list` in a Codex sandbox made by `sbx` shows the seven plugins enabled. The Playwright kit was not rebuilt, CI does it. The form lists the kits in install order, Node.js first, not in the order of the wireframe

| Task | Validation | Result |
| ---- | ---------- | ------ |
| 1.1 | `docker buildx build` of the kit; its install hooks run in both real images after the agent's own ones, with only the environment a hook gets | built; seven plugins enabled in both; Codex's settings all kept, no Claude file written; Claude's plugins still enabled once its user settings are replaced |
| 1.2 | the Playwright install hook, then a Chromium launch, in the Codex image | Chromium 159 renders a page with the kit's library list |
| 1.3 | `pnpm test`: `kits.test.ts`, adapter arguments, start and attach use cases | the kits of each agent in both views, dependencies first; none for an empty list; unknown kit refused, nothing run; Claude's arguments unchanged |
| 2.1 | built app with a fake `sbx`: `session.start` with malformed, unknown or another agent's kits, in both views | « Invalid session request. », `sbx run` never called |
| 2.2 | `kit-choice.test.ts`; every browser scenario of the phase in the built app with a fake `sbx` | all pass |
| 2.3 | reading of both memory files | the kits per agent and the form described |
