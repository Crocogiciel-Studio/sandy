# Assert: clone mode when creating a sandbox

## Round 1

- Head: `2a9475f`
- Uncommitted changes: yes
- Verdict: PASS

| Check | Exit | Failure |
| --- | --- | --- |
| `pnpm typecheck` | 0 | |
| `pnpm lint` | 0 | |
| `pnpm test` | 0 | |
| `pnpm build` | 0 | |
