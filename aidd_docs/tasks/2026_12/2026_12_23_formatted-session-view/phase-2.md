---
status: pending
---

# Instruction: Fil d'agent : domaine, codec Claude, commande sbx

## Architecture projection

```txt
.
├── scripts/
│   └── probe-formatted-session.sh ✅
└── src/
    ├── core/
    │   ├── domain/
    │   │   ├── feed.ts ✅
    │   │   └── feed.test.ts ✅
    │   └── ports/
    │       ├── agent-protocol.ts ✅
    │       └── sandbox-provider.ts ✏️
    └── adapters/
        ├── agent-protocol/
        │   └── claude/
        │       ├── __fixtures__/
        │       │   └── stream.jsonl ✅
        │       ├── claude-stream.ts ✅
        │       └── claude-stream.test.ts ✅
        └── sandbox/
            └── sbx/
                ├── sbx-sandbox-provider.ts ✏️
                └── sbx-sandbox-provider.test.ts ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | fixture NDJSON : init, texte, `tool_use` Bash, `tool_result`, `Edit`, `control_request` Bash, `control_request` AskUserQuestion, `result` | fixture lisible | system |
| Happy path | décoder la fixture | événements du fil : message de l'agent (markdown brut), appel d'outil (nom, entrée résumée), résultat d'outil (lié à son appel, erreur ou non), modification de fichier (chemin, ancien et nouveau texte), demande de permission, question, fin de tour | system |
| Happy path | encoder un message, une permission accordée, refusée, une réponse à une question | lignes JSON conformes au protocole (`user`, `control_response` allow/deny, `updatedInput.answers`) | system |
| Happy path | rejouer un historique où une demande a reçu sa réponse (ligne `in`) | la demande est marquée résolue | system |
| Edge case | ligne non JSON ou type inconnu | ignorée, aucune exception | system |
| Edge case | `control_cancel_request` | la demande correspondante est marquée annulée | system |
| Edge case | état d'activité | `working` après un envoi ou un message de l'agent, `attention` tant qu'une demande est ouverte, `waiting` après `result` | system |

## Tasks to do

### `1)` Domaine du fil

> Un modèle du fil indépendant de l'agent.

1. `feed.ts` : types `FeedEvent` (agent-text, tool-call, tool-result, file-edit, permission-request, question, request-resolved, turn-ended, user-message, notice) et `Reply` (message, permission allow/deny, answers) ; réducteur pur `reduceFeed(state, event)` qui tient la liste affichée, les demandes ouvertes et l'activité (`working`/`waiting`/`attention`).

### `2)` Port et codec Claude

> Le format de Claude Code est traduit dans le fil, dans les deux sens.

1. `agent-protocol.ts` : `AgentProtocol { agent; args(request: { resumeId?: string }): string[]; initialLines(): string[]; decode(stream, line): FeedEvent[]; encode(reply): string; conversationId(event) }` : `args` est l'argv de l'agent (seule source), `initialLines` la poignée de main éventuelle (vide pour Claude), l'identifiant de conversation vient du message `system`/`init`.
2. `claude-stream.ts` : décode les lignes `out` et les lignes `in` (messages et réponses déjà envoyés) ; `AskUserQuestion` en demande devient une `question` ; `Edit`/`MultiEdit`/`Write` deviennent des `file-edit` ; texte brut des sorties d'outils tronqué pour l'affichage.
3. Preuve au plus tôt : livrer `scripts/probe-formatted-session.sh` (crée une sandbox jetable, envoie un message qui déclenche une commande Bash, écrit la sortie brute) pour que l'utilisateur le lance sur Mac dès cette phase poussée. Sa sortie confirme `sbx exec -i`, l'arrivée d'un `can_use_tool` et sert de fixture de référence.
4. En attendant, capturer la fixture depuis un vrai `claude -p --input-format stream-json --output-format stream-json --verbose` si l'environnement le permet, sinon l'écrire d'après les types du SDK (noter l'origine dans le test).

### `3)` Commande sbx

> sbx prépare la sandbox puis lance l'agent en tubes.

1. `sandbox-provider.ts` : `prepare(request: { agent; projectPath; name }): Promise<void>` (crée ou redémarre, kits compris) et `streamCommand(request: { name; projectPath; argv: string[] }): SessionCommand`, qui ne fait qu'envelopper l'argv du protocole.
2. `sbx-sandbox-provider.ts` : `prepare` = `sbx run -d <agent> <projet> --name <n> --kit …` (même construction que `sessionCommand`, sans `agentArgs`), avec un délai propre de 10 minutes au lieu des 60 s de `runSbx` (création et kits) ; `streamCommand` = `sbx exec -i -w <projet> <n> <argv…>`. Pour Claude, `args` = `claude -p --input-format stream-json --output-format stream-json --verbose [--resume <id>]`. `exec -i` et `run -d` existent dès v0.49.2 (`MIN_SBX_VERSION`), vérifié sur les binaires v0.49.2 et v0.57.0.
3. Test de l'adapter avec un `RunSbx` factice : arguments exacts, `--name` toujours présent.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | les cas d'activité du Test Scope passent dans `feed.test.ts` |
| 2 | décoder puis rejouer la fixture donne le fil attendu ; encoder donne les lignes attendues |
| 3 | les arguments de `prepare` et `streamCommand` sont figés par test ; `pnpm lint` confirme que `core` n'importe rien ; le script de sonde est poussé et décrit dans la PR |
