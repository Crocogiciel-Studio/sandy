---
status: pending
---

# Instruction: Insert a command into the session

## Architecture projection

```txt
.
├── aidd_docs/
│   └── memory/
│       ├── codebase-map.md ✏️
│       ├── design.md ✏️
│       └── navigation.md ✏️
└── src/
    └── ui/
        ├── app/
        │   ├── App.tsx ✏️
        │   └── app.css ✏️
        └── features/
            ├── feed/
            │   ├── Composer.tsx ✏️
            │   ├── FeedView.tsx ✏️
            │   ├── command-menu.test.ts ✏️
            │   └── command-menu.ts ✏️
            └── guide/
                ├── GuidePanel.tsx ✏️
                ├── aidd-guide.test.ts ✏️
                └── aidd-guide.ts ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | start the built app with a fake `sbx`, a terminal session and a formatted one | both are listed | browser |
| Happy path   | insert a command in the formatted session | the composer holds the command and a space, has the focus, nothing is sent | browser |
| Happy path   | insert a command in the terminal session | the agent receives the command as a paste, without Enter; the terminal has the focus | browser |
| Edge case    | insert with a draft in the composer | the command comes before the draft, which is kept | browser |
| Edge case    | insert the same command twice in the formatted session | it is there once | browser |
| Edge case    | the session's command list is known and lacks the command | the guide says it is not available in this session and why; no Insert | browser |
| Edge case    | the terminal agent asks for a permission, or the session ended | Insert is disabled or absent | browser |
| Edge case    | another agent than Claude or Codex, or no session | Copy only | browser |
| Teardown     | quit the app and remove its user data folder | nothing left running | system |

## Wireframe

```txt
┌──────────────────────┐
│ (1) Step             │
│  what · why          │
│  /command            │
│  [Insert] [Copy]     │
│ (2) Unavailable note │
└──────────────────────┘
```

1. Step: Insert appears only with a session that can take it.
2. Note: once per situation, when the session lacks its commands.

## Tasks to do

### `1)` Decide when to insert

> One pure function, tested.

1. In `aidd-guide.ts`, from the active session's agent, view, state and known commands, return for a command: insert, wait, copy only, or missing. An empty command list means unknown, not missing. A terminal without a reported state can be inserted into.

### `2)` Insert

> Put the command in the input, never send it.

1. Terminal: `xterm.paste` of the command and a space, then focus.
2. Formatted: `App` passes the insertion to the `FeedView` of that session, then its `Composer`, which puts the command before the draft with a pure function in `command-menu.ts`, unless the draft already starts with it, then takes the focus.
3. `GuidePanel` subscribes to the active formatted session's feed for its commands.

### `3)` Document and check

> Keep the memory true and the checks green.

1. Describe the guide in `design.md`, `codebase-map.md` and `navigation.md`, in French, briefly.
2. Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1 | Each case of the test scope gives the expected choice in unit tests |
| 2 | The command lands in the input of both views, unsent, and a draft is kept |
| 3 | The three memory files describe the guide; the four commands pass |
