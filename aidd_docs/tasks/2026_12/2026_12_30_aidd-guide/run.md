# Run: AIDD guide beside the session

## Run 1

- Head: `08310d9`
- Left: a pasted `$aidd-dev:01-plan` triggering the skill in a signed-in Codex, and a real `sbx`, are not verified. The browser scenarios ran in the built app on Linux with a fake `sbx`.

| Task | Validation | Result |
| ---- | ---------- | ------ |
| 1.1 | `pnpm test`; the 19 skills named compared with the installed plugin folders | tests pass; every skill exists |
| 1.2 | browser scenarios of phase 1 | the guide opens beside every view with the session still mounted, reopens on its situation, copies exact commands, works by keyboard |
| 2.1 | `pnpm test` | every choice of the test scope is covered |
| 2.2 | browser scenarios of phase 2 | the terminal gets a bracketed paste without Enter; the composer gets the command before the draft, once, unsent |
| 2.3 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` | exit 0 for the four; the three memory files describe the guide |

## Run 2

- Head: `9cff3d3`
- Left: the repairs of review round 1. Its limits stay open: a refused permission in a real Claude terminal, a signed-in Codex, a real `sbx`. Only AIDD commands (`aidd-…:…`) are replaced; another plugin's lone command is kept.

| Task | Validation | Result |
| ---- | ---------- | ------ |
| 1.1 | browser scenario: the commit step of « Check and ship your work » and of « Build a feature » | the first asks for a new branch, then push; the second is unchanged |
| 1.2 | browser scenarios of phase 1, run again | all pass |
| 2.1 | `pnpm test`, unchanged code | the choices still hold |
| 2.2 | `pnpm test`; browser scenarios: terminal help, two different commands in a row, drafts | the terminal help says to insert before typing, the formatted one does not; a lone AIDD command is replaced; a path, a request and a command with its request are kept |
| 2.3 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` | exit 0 for the four; `design.md` describes where the command lands |
