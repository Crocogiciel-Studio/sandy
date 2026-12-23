---
objective: "Une session Claude Code (et Codex si son protocole le permet) s'ouvre au choix dans une vue formatée, pilotée par la sortie structurée de l'agent, sans régression de la vue terminal."
status: implemented
---

# Plan: Vue de session formatée

Source: `aidd_docs/tasks/2026_12/2026_12_23_formatted-session-view/spec.md` (epic #108)

## Phases

| #   | Phase | File | Depends on |
| --- | ----- | ---- | ---------- |
| 1   | Sessions « pipe » dans le pty-host | [`phase-1.md`](./phase-1.md) | none |
| 2   | Fil d'agent : domaine, codec Claude, commande sbx | [`phase-2.md`](./phase-2.md) | 1 |
| 3   | Shell : démarrer, rattacher et piloter une session formatée | [`phase-3.md`](./phase-3.md) | 2 |
| 4   | UI : choix de vue et vue formatée | [`phase-4.md`](./phase-4.md) | 3 |
| 5   | Domaines bloqués dans la vue formatée | [`phase-5.md`](./phase-5.md) | 4 |
| 6   | Codex : spike puis codec | [`phase-6.md`](./phase-6.md) | 4 |
| 7   | Docs et vérifications | [`phase-7.md`](./phase-7.md) | 5, 6 |

## External sources

| URL | What it settled |
| --- | --------------- |
| https://github.com/docker/sbx-releases/releases/tag/v0.57.0 (`sbx exec --help`, `sbx run --help` du binaire) | `sbx exec -i [-w DIR] SANDBOX CMD…` garde stdin ouvert sans TTY ; `sbx run -d … --name N` crée ou redémarre la sandbox sans session ; `sbx run` sans TTY n'est pas documenté hors cloud (refusé en cloud) |
| https://code.claude.com/docs/en/cli-reference (`claude --help`, Claude Code 2.1.357) | `-p --input-format stream-json --output-format stream-json --verbose` ; `--permission-prompts host` (défaut) envoie les demandes de permission à l'hôte ; `--continue`/`--resume` marchent avec `-p` |
| https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk (0.3.357, `sdk.d.ts` / `sdk-tools.d.ts`) | messages NDJSON `system`/`assistant`/`user`/`result`/`control_request`/`control_cancel_request` ; demande `control_request{request_id, request:{subtype:'can_use_tool', tool_name, input}}` ; réponse `control_response{response:{subtype:'success', request_id, response:{behavior:'allow', updatedInput?} \| {behavior:'deny', message}}}` ; `AskUserQuestion` répond via `updatedInput.answers` (question → réponse) |

## Impact

| Category | Verdict and evidence | Handled in |
| -------- | -------------------- | ---------- |
| runtime | non vérifié : `sbx exec -i` sur une vraie sandbox (utilisateur, droits, credentials de l'agent via le proxy, PATH de `claude`) ; aucune sandbox connectée ici. Flags présents dès v0.49.2 (observé sur les binaires). Sonde livrée en phase 2 pour que l'utilisateur le vérifie sur Mac avant la phase 4 | 2, 4 |
| runtime | non vérifié : protocole interactif de Codex (`codex app-server` ?) | 6 |
| regression | moyen : `pty-host` (protocole, sessions), `ipc/session.ts`, `App.tsx`, `Terminal.tsx`. Couverts par `host.test.ts`, `host-server.test.ts`, `screen.test.ts` et les tests UI purs ; la vue terminal doit rester identique | 1, 3, 4 |
| architecture | le `pty-host` gagne un second type de session (processus à tubes, journal de lignes) ; nouveau port `AgentProtocol` dans `core`, codecs dans `adapters/agent-protocol/*` ; types du fil dupliqués dans `contracts` (motif de `Preferences`) ; `PROTOCOL_VERSION` passe à 2 | 1, 2, 3 |
| documentation | `architecture.md`, `codebase-map.md`, `design.md`, `desktop.md`, `project-brief.md` | 7 |

## Rules

| Rule | Why it applies |
| ---- | -------------- |
| `core` en TS pur, frontières vérifiées par le lint | le domaine du fil et le port vont dans `core`, l'UI n'importe que `contracts` |
| Changement de forme d'un message hôte ⇒ monter `PROTOCOL_VERSION` (`hello`/`shutdown` inchangés) | phase 1 |
| `sbx` seule source de vérité, `--name` toujours fixé | la commande formatée nomme la sandbox comme aujourd'hui |
| Interface en anglais, tokens CSS uniquement, styles en classes dans `app.css` | phases 4 et 5 |
| Réutiliser avant de construire | markdown via `react-markdown` + `remark-gfm`, diffs via `diff` (jsdiff) |
| Conventional Commits, sans attribution | chaque phase est commitée et poussée |

## Decisions

| Decision | Why |
| -------- | --- |
| L'agent formaté tourne via `sbx run -d` (création, kits) puis `sbx exec -i -w <projet> <sandbox> <agent> …` lancé par le `pty-host` en tubes, sans PTY | un PTY tronque les lignes au-delà de 4096 octets en mode canonique et fait l'écho de l'entrée ; les tubes donnent un NDJSON propre, et le `pty-host` garde la survie à l'app |
| Le `pty-host` ne comprend aucun protocole d'agent : il journalise chaque ligne entrante et sortante et la rejoue au rattachement | il reste agnostique (Claude et Codex parlent tous deux NDJSON sur stdio) ; rejouer aussi les réponses envoyées permet de savoir quelles demandes sont encore en attente après un redémarrage |
| Pas d'Agent SDK : codec maison sur le protocole stream-json | le SDK doit tourner là où vit le processus (le `pty-host`, agnostique) et n'apporte que des types ; le codec se limite à ce que la vue affiche |
| Le décodage se fait dans le process principal (adapter) et l'UI reçoit des événements typés | l'UI ne peut importer que `contracts`, et le format d'un agent est un détail d'adapter |
