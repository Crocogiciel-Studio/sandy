# Challenge: kits per agent, chosen when creating a sandbox

## Round 1

Aim: a new Claude or Codex sandbox starts with the kits its user chose, all of them by default

### Deal breakers

- None

### To decide

- None

### Suggestions

- The AIDD install calls the GitHub API without signing in (seven connections to `api.github.com` observed for one install), and GitHub limits such calls per address: many sandboxes created within an hour could make the creation fail → fetch the framework at a pinned version when the kit is built; until then, unticking AIDD lets the sandbox start

### Holds

- A formatted launch that fails or is cancelled after the user opened Settings brings back the agent, folder, view, workspace and kits
- A first install attempt that fails is retried; three failures stop the hook with an error
- An install killed halfway leaves the lock of the `aidd` CLI: the retries stop with its message, not with a half-installed kit reported as good
- Codex's own `config.toml` keys survive the install, and seven plugins are enabled
- Unticking AIDD no longer removes access to `github.com`, which the network kit now grants
