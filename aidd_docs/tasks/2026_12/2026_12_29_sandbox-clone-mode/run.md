# Run: clone mode when creating a sandbox

## Run 1

- Head: `2a9475f`
- Left: nothing was run against a signed-in `sbx` or in a displayed window. To test on the user's Mac: creating a clone in both views, reopening it, a project in a subfolder of its repository, the error of `sbx` outside a Git repository, a drop in a clone, the preset of the form from Settings

| Task | Validation | Result |
| ---- | ---------- | ------ |
| 1.1 | `pnpm test`: adapter arguments, start and attach use cases; throwaway test of `session:start` | `--clone` before the kits and `--` in both views; mounted arguments unchanged; no clone asked when re-attaching; unknown mode refused |
| 1.2 | `pnpm test`: `clone-remote.test.ts`, `list()` on temporary repositories | exact remote only, found from a subfolder; no repository, `.git` file or unreadable config read as not cloned |
| 1.3 | `pnpm test`: `drop-files.test.ts` | present file keeps its path, absent file copied; mounted project copies nothing and asks about no file |
| 1.4 | `pnpm test`: preferences and their store | the default is read back from the file; an unusable value gives mounted |
| 2.1 | `pnpm typecheck`; throwaway static render of the form | « Mounted » selected with no saved default; preset and start requests checked by types and reading only |
| 2.2 | `pnpm test`: `delete-warning.test.ts`; throwaway static render of the project page | only the cloned sandbox has the mark and the warning |
| 2.3 | reading of the three memory files | both modes described |
