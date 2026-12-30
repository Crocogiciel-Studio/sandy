# Review: AIDD guide beside the session

## Round 1

- Diff: `origin/main...9cff3d3`
- Uncommitted changes: yes
- Axes: code, relevancy
- Verdict: changes-requested, because two major findings

### Assumptions

- The skills cited behave as the guide says — finding for the « ship » situation, the others checked hold, checked at `src/ui/features/guide/aidd-guide.ts:206`
- A pasted command lands where the agent reads it as a command — finding in a terminal that holds a draft, checked at `src/ui/app/App.tsx:282`
- A formatted session's commands carry the same sign as the guide's — holds, checked at `src/adapters/agent-protocol/codex/codex-app-server.ts:88`
- An insertion for one session never reaches another, nor replays — holds, checked at `src/ui/app/App.tsx:311`
- An empty command list means unknown, not missing — holds, checked at `src/ui/features/guide/aidd-guide.ts:248`
- « attention » in a terminal means a request is open now — limit, checked at `src/adapters/sandbox/sbx/agent-hooks.ts:9`

### Findings

- `src/ui/features/guide/aidd-guide.ts:210` : « Check and ship your work » reuses the feature's last steps, but nothing before them creates a branch; a beginner whose change sits on `main` is told to run the commit skill with `push`, which pushes `main`, and the pull request step then has nothing to propose. Proof `src/ui/features/guide/aidd-guide.ts:69` (the example is only `push`; aidd-vcs 2.6.0 `01-commit` pushes the current branch, `02-pull-request` says « Never commit, push, or branch here », and only aidd-dev `02-implement` creates one) → give the commit step an example that asks for it, such as `on a new branch if I am on the main one, then push`, and say why in its text — 🟡 major
- `src/ui/features/guide/GuidePanel.tsx:11` : in a terminal, Insert pastes at the cursor, so a request already typed comes before the command (`add a filter/aidd-dev:01-plan `) and Claude takes it all as plain text; the help does not warn. Proof `src/ui/app/App.tsx:282` and `src/ui/features/feed/command-menu.ts:13` (« Commands only work at the start of a message ») → sandy cannot read the terminal's draft: add to the help « In a terminal, insert it before you type anything. » — 🟡 major
- `aidd_docs/memory/design.md:51` : says the command is inserted before the draft for any session, which is true of the formatted view only. Proof `src/ui/app/App.tsx:282` → write « avant le brouillon en vue formatée, au curseur dans un terminal » — 🟢 minor

### Limits

- After a permission is refused or interrupted in a Claude terminal, the state may stay « attention » until the next message, since only `UserPromptSubmit`, `PostToolUse` and `Stop` clear it: Insert would stay disabled with nothing to answer, Copy still working — refuse a permission in a real Claude terminal and look at Insert
- With the focus in a terminal, Tab goes to the agent, so the keyboard cannot return to the guide; the sidebar already had this limit — decide whether an app shortcut is wanted, outside this change
- A pasted `$aidd-dev:01-plan` in a signed-in Codex, and the command list of a real `sbx` session, were never seen — a run on the user's machine
