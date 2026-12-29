---
type: spike
status: resolved
source: aidd_docs/tasks/2026_12/2026_12_23_formatted-session-view/phase-6.md
---

# Spike: Codex structured protocol

## Question

sandy peut-elle piloter Codex CLI en conversation interactive structurée sur stdio (sans TTY), depuis `sbx exec -i -w <project> <sandbox> codex …`, avec : messages utilisateur, texte de l'agent en flux, commandes et leur sortie, modifications de fichiers et diffs, demandes d'approbation tranchées par l'hôte, questions à l'utilisateur, fin de tour, et reprise d'une conversation par identifiant ? Et cela tient-il dans le port `AgentProtocol` ?

## Decision

Écrire le codec `adapters/agent-protocol/codex` (phase 6) et proposer la vue formatée pour Codex, ou laisser Codex en vue terminal avec la raison notée.

## Bounds

- Evidence needed : source de `openai/codex` (`codex-rs/app-server-protocol`, `codex-rs/app-server`, `codex-rs/exec`), binaire officiel npm `@openai/codex`, et un échange réel sur un tube.
- Stop when : chaque interaction a un verdict et une forme de message suffisante pour écrire le codec.

## Investigation

| Attempt | Evidence | Result |
| ------- | -------- | ------ |
| Clone `openai/codex` (commit `52baeae`, 2026-12-23) | `app-server-protocol/src/protocol/common.rs`, `v1.rs`, `v2/*.rs`, `schema/typescript/v2/*.ts` (généré par ts-rs) | liste des méthodes client, requêtes serveur et notifications ; formes exactes ci-dessous |
| Transport | `app-server-transport/src/transport/stdio.rs`, `app-server-protocol/src/rpc.rs` | une ligne JSON par message (lecture `stdin().lines()`, écriture + `\n`) ; « JSON-RPC » sans champ `"jsonrpc": "2.0"` ; `id` entier ou chaîne |
| Binaire npm `@openai/codex@0.180.0-linux-arm64` (`latest` = 0.180.0 ; 0.181.0-alpha.7 publiée le même jour) | `codex --help`, `codex app-server --help`, `codex exec --help` | `app-server` marqué `[experimental]`, transport `stdio://` par défaut ; pas de sous-commande `proto` ; `exec resume [SESSION_ID]` existe |
| Échange réel `codex app-server` sur un tube, sans connexion OpenAI | script Python : `initialize`, `initialized`, `thread/start`, `turn/start`, `thread/resume` dans un nouveau processus | fonctionne sans TTY ; journaux sur stderr uniquement ; requêtes envoyées d'un bloc acceptées dans l'ordre ; tour terminé par `turn/completed` `status: "failed"` (401) ; reprise par id OK dans un nouveau processus |
| `codex exec --json` | `exec/src/exec_events.rs`, `exec/src/approval_warning.rs`, `exec/src/lib.rs` | événements `thread.started`, `turn.started`, `item.*`, `turn.completed`, `turn.failed` ; un seul tour par processus ; **rejette d'office toute demande d'approbation** |
| Questions à l'utilisateur | `core/src/tools/handlers/request_user_input_spec.rs`, `tools/src/tool_config.rs`, `features/src/lib.rs` | `item/tool/requestUserInput` n'existe qu'en mode Plan (`turn/start.collaborationMode`, expérimental), ou avec la feature `default_mode_request_user_input` (`UnderDevelopment`, désactivée) |
| Ordre des items autour d'une approbation | `app-server/src/bespoke_event_handling.rs`, `app-server/tests/suite/v2/thread_resume.rs` | fichier : `item/started` `fileChange` (avec `changes[].diff`) puis la requête d'approbation sur le même `itemId` ; commande : la requête arrive sans `item/started` préalable, l'item démarre après |

### Comparaison des modes

| Mode | Interactif | Approbations par l'hôte | Reprise | Verdict |
| --- | --- | --- | --- | --- |
| `codex app-server` (stdio) | oui : plusieurs `turn/start` par fil | oui : requêtes serveur → client | `thread/resume {threadId}` | **retenu** |
| `codex exec --json` | non : un prompt, un tour, puis sortie | non : rejetées automatiquement | `codex exec resume <id>` (un processus par tour) | insuffisant |
| `codex proto` | n'existe pas en 0.180.0 | | | n/a |

### Formes de messages (`codex app-server`, v2)

Client → serveur (requête : `{"id","method","params"}` ; réponse : `{"id","result"}` ou `{"id","error":{"code","message"}}`) :

| Besoin | Méthode | Champs clés |
| --- | --- | --- |
| Poignée de main | `initialize` puis notification `initialized` (sans `id`) | `clientInfo: {name, title, version}` ; `capabilities` facultatif (`experimentalApi`, défaut `false`). Toute requête avant : `Not initialized` |
| Nouveau fil | `thread/start` | `cwd`, `approvalPolicy` (`"untrusted"`, `"on-request"`, `"never"`, `{granular}`), `sandbox` (`"read-only"`, `"workspace-write"`, `"danger-full-access"`), `model?` ; réponse `result.thread.id` (UUIDv7) |
| Reprendre | `thread/resume` | `threadId`, `excludeTurns: true` (l'historique complet est déprécié pour les fils paginés) ; id inconnu : `-32600 no rollout found for thread id …` |
| Message utilisateur | `turn/start` | `threadId`, `input: [{"type":"text","text","text_elements":[]}]` ; réponse `result.turn.id`, `status: "inProgress"` |
| Message pendant un tour | `turn/steer` | `threadId`, `input`, `expectedTurnId` (échoue si ce n'est plus le tour actif) |
| Interrompre | `turn/interrupt` | `threadId`, `turnId` |

Serveur → client, notifications (`{"method","params","emittedAtMs"}`) :

| Besoin | Méthode | Champs clés |
| --- | --- | --- |
| Identifiant de conversation | `thread/started` | `thread.id` |
| Début de tour | `turn/started` | `threadId`, `turn.id` |
| Item démarré / terminé | `item/started`, `item/completed` | `item.type`, `item.id`, `threadId`, `turnId` |
| Texte de l'agent en flux | `item/agentMessage/delta` | `itemId`, `delta` ; texte final dans `item/completed` `agentMessage.text` |
| Commande | items `commandExecution` | `command`, `cwd`, `status` (`inProgress`, `completed`, `failed`, `declined`), `aggregatedOutput`, `exitCode`, `durationMs` |
| Sortie de commande en flux | `item/commandExecution/outputDelta` | `itemId`, `delta` (texte brut) |
| Modification de fichiers | items `fileChange` | `changes: [{path, kind: {type: "add"|"delete"|"update", move_path}, diff}]`, `status` |
| Diff agrégé du tour | `turn/diff/updated` | `turnId`, `diff` (unifié) |
| Demande tranchée | `serverRequest/resolved` | `threadId`, `requestId` |
| Erreur | `error` | `error.message`, `willRetry` (vrai pendant les reconnexions) |
| Fin de tour | `turn/completed` | `turn.status` (`completed`, `interrupted`, `failed`), `turn.error` |

Autres items possibles, à afficher en notice ou ignorer : `reasoning`, `plan`, `mcpToolCall`, `webSearch`, `contextCompaction`, etc. Notifications sans intérêt pour le fil : `remoteControl/status/changed`, `thread/status/changed`, `thread/tokenUsage/updated`, `warning`, `deprecationNotice`.

Serveur → client, requêtes (`{"id","method","params"}`, réponse attendue `{"id": <même id>, "result": …}`) :

| Besoin | Méthode | Params clés | Réponse |
| --- | --- | --- | --- |
| Approuver une commande | `item/commandExecution/requestApproval` | `threadId`, `turnId`, `itemId`, `kind` (`command`, `humanCommand`, `writeStdin`), `command`, `cwd`, `reason`, `approvalId?` | `{"decision": "accept" \| "acceptForSession" \| "decline" \| "cancel"}` |
| Approuver un patch | `item/fileChange/requestApproval` | `threadId`, `turnId`, `itemId` (= id de l'item `fileChange` déjà annoncé), `reason`, `grantRoot` | `{"decision": "accept" \| "acceptForSession" \| "decline" \| "cancel"}` |
| Question (mode Plan seulement) | `item/tool/requestUserInput` (expérimental) | `questions: [{id, header, question, options, isOther, isSecret}]`, `isBlocking` | `{"answers": {"<questionId>": {"answers": ["…"]}}}` |
| Autres (hors v1) | `item/permissions/requestApproval`, `mcpServer/elicitation/request`, `item/tool/call` | | à refuser ou ignorer |

### Exemple de tour (NDJSON)

Dérivé des sources et de l'échange réel : `initialize`, `thread/start`, `turn/start`, `turn/started` et les `item/*` du message utilisateur sont observés ; le texte, la commande et l'approbation sont reconstruits depuis les types du protocole (pas de compte OpenAI ici). Champs non utiles omis.

```jsonl
{"id":"s-0","method":"initialize","params":{"clientInfo":{"name":"sandy","title":null,"version":"0.1.0"}}}
{"method":"initialized"}
{"id":"s-1","method":"thread/start","params":{"cwd":"/Users/me/app","approvalPolicy":"on-request","sandbox":"workspace-write"}}
{"id":"s-0","result":{"userAgent":"sandy/0.180.0 (…)","codexHome":"/home/agent/.codex","platformFamily":"unix","platformOs":"linux"}}
{"id":"s-1","result":{"thread":{"id":"01a2a266-6059-7951-b115-f686b46906b0","status":{"type":"idle"},"turns":[]},"model":"…","approvalPolicy":"on-request"}}
{"method":"thread/started","params":{"thread":{"id":"01a2a266-6059-7951-b115-f686b46906b0"}},"emittedAtMs":1798020948000}
{"id":"s-2","method":"turn/start","params":{"threadId":"01a2a266-6059-7951-b115-f686b46906b0","input":[{"type":"text","text":"run the tests","text_elements":[]}]}}
{"id":"s-2","result":{"turn":{"id":"01a2a266-60be-7323-b015-de2228b20a36","items":[],"status":"inProgress","error":null}}}
{"method":"turn/started","params":{"threadId":"01a2a266-6059-7951-b115-f686b46906b0","turn":{"id":"01a2a266-60be-7323-b015-de2228b20a36","status":"inProgress"}},"emittedAtMs":1798020948168}
{"method":"item/completed","params":{"item":{"type":"userMessage","id":"u1","content":[{"type":"text","text":"run the tests","text_elements":[]}]},"threadId":"01a2a266-6059-7951-b115-f686b46906b0","turnId":"01a2a266-60be-7323-b015-de2228b20a36"},"emittedAtMs":1798020948255}
{"method":"item/agentMessage/delta","params":{"threadId":"01a2a266-6059-7951-b115-f686b46906b0","turnId":"01a2a266-60be-7323-b015-de2228b20a36","itemId":"m1","delta":"Running the test suite."},"emittedAtMs":1798020949000}
{"id":0,"method":"item/commandExecution/requestApproval","params":{"kind":"command","threadId":"01a2a266-6059-7951-b115-f686b46906b0","turnId":"01a2a266-60be-7323-b015-de2228b20a36","itemId":"call_1","startedAtMs":1798020949100,"environmentId":null,"command":"pnpm test","cwd":"/Users/me/app","reason":"needs network"}}
{"id":0,"result":{"decision":"accept"}}
{"method":"serverRequest/resolved","params":{"threadId":"01a2a266-6059-7951-b115-f686b46906b0","requestId":0},"emittedAtMs":1798020951000}
{"method":"item/started","params":{"item":{"type":"commandExecution","id":"call_1","command":"pnpm test","cwd":"/Users/me/app","status":"inProgress","aggregatedOutput":null,"exitCode":null},"threadId":"01a2a266-6059-7951-b115-f686b46906b0","turnId":"01a2a266-60be-7323-b015-de2228b20a36"},"emittedAtMs":1798020951010}
{"method":"item/commandExecution/outputDelta","params":{"threadId":"01a2a266-6059-7951-b115-f686b46906b0","turnId":"01a2a266-60be-7323-b015-de2228b20a36","itemId":"call_1","delta":"12 passed\n"},"emittedAtMs":1798020953000}
{"method":"item/completed","params":{"item":{"type":"commandExecution","id":"call_1","command":"pnpm test","status":"completed","aggregatedOutput":"12 passed\n","exitCode":0,"durationMs":1990},"threadId":"01a2a266-6059-7951-b115-f686b46906b0","turnId":"01a2a266-60be-7323-b015-de2228b20a36"},"emittedAtMs":1798020953010}
{"method":"item/completed","params":{"item":{"type":"agentMessage","id":"m1","text":"All 12 tests pass."},"threadId":"01a2a266-6059-7951-b115-f686b46906b0","turnId":"01a2a266-60be-7323-b015-de2228b20a36"},"emittedAtMs":1798020953500}
{"method":"turn/completed","params":{"threadId":"01a2a266-6059-7951-b115-f686b46906b0","turn":{"id":"01a2a266-60be-7323-b015-de2228b20a36","status":"completed","error":null}},"emittedAtMs":1798020953600}
```

### Projection sur `AgentProtocol`

| Membre | Codex |
| --- | --- |
| `args({resumeId})` | `["codex", "app-server"]` dans les deux cas : la reprise passe par le protocole, pas par l'argv |
| `initialLines()` | `initialize`, `initialized`, puis `thread/start {cwd, approvalPolicy, sandbox}` ou `thread/resume {threadId: resumeId, excludeTurns: true}` : envoyables d'un bloc, sans attendre les réponses (vérifié). `initialLines` doit donc connaître `resumeId` et le `cwd` |
| `decode('out', line)` | réponses à `thread/start`/`thread/resume`/`turn/start` → identifiants ; notifications → `agent-text`, `tool-call`, `tool-result`, `file-edit`, `turn-ended`, `user-message`, `notice` ; requêtes serveur → `permission-request`/`question` avec l'`id` JSON-RPC comme identifiant de demande ; `serverRequest/resolved` → `request-resolved` |
| `decode('err', line)` | journaux `tracing` (texte coloré ANSI) : à ignorer ou en `notice` |
| `decode('in', line)` | rejeu des lignes envoyées : `turn/start` → `user-message`, réponse `{"id","result":{"decision"}}` → `request-resolved` |
| `encode(message)` | `turn/start {threadId, input}`, ou `turn/steer {…, expectedTurnId}` si un tour est en cours |
| `encode(permission)` | `{"id": <id de la requête>, "result": {"decision": "accept" \| "decline"}}` (même forme pour commande et patch) |
| `encode(answers)` | `{"id": <id>, "result": {"answers": {"<qid>": {"answers": ["…"]}}}}` |
| `conversationId(event)` | `result.thread.id` de `thread/start` (ou `thread/started.thread.id`) ; égal à `resumeId` à la reprise |

## Outcome

- Result : **pilotable avec contournement.** `codex app-server` sur stdio couvre toute la conversation : messages, texte en flux, commandes et sortie, fichiers et diffs, approbations tranchées par l'hôte, fin de tour, reprise par id. `codex exec --json` ne convient pas (un tour par processus, approbations rejetées). Contournements :
  - le codec est **à état** : `turn/start`, `turn/steer` et `turn/interrupt` exigent le `threadId` (connu seulement par la réponse à `thread/start` pour un nouveau fil) et le `turnId` courant, que `decode` doit retenir pour `encode` ; une instance de codec par session ;
  - les `id` des requêtes client doivent être uniques par connexion : un préfixe et un compteur (`"s-<n>"`) ou un UUID, pour ne pas les confondre avec les `id` des requêtes serveur (entiers à partir de 0) ;
  - les questions à l'utilisateur n'existent qu'en mode Plan, expérimental : en mode par défaut, l'agent pose ses questions en texte et termine le tour ; la v1 peut ne pas les gérer.
- Confidence : élevée pour les méthodes, les champs et le transport (source au commit `52baeae`, binaire 0.180.0, échange réel jusqu'à `turn/completed` et reprise). Moyenne pour la séquence d'un tour réussi (texte, commande, approbation, patch) : reconstruite depuis le code et les tests, pas observée, faute de compte OpenAI.
- Remaining uncertainty :
  - stabilité : `app-server` est `[experimental]` dans le `--help` ; pas de version de protocole négociée (`initialize` n'en échange aucune) ; plusieurs releases par jour ; champs et méthodes expérimentaux derrière `capabilities.experimentalApi` (à laisser à `false`). `codex app-server generate-json-schema` permet de figer le schéma par version ;
  - dans une sandbox `sbx` : comment `sbx` configure Codex (connexion, `approval_policy`, sandbox interne). Le bac à sable propre de Codex (`workspace-write`) peut ne pas fonctionner dans la microVM ; avec `approvalPolicy: "never"` ou `danger-full-access`, aucune demande d'approbation n'arrive. À vérifier avec `sbx exec -i` sur une vraie sandbox ;
  - une approbation en attente meurt avec le processus : la reprise d'un tour en cours (`item/started` rejoué) ne vaut que pour une reconnexion au même serveur, pas après la fin de `sbx exec` ;
  - comportement d'un `turn/start` envoyé pendant un tour actif (file ou erreur) : non vérifié, d'où `turn/steer`.

## Follow-up

- Phase 6, tâche 2 : écrire `codex-app-server.ts` (codec à état) et sa fixture `app-server.jsonl` à partir de l'exemple ci-dessus, puis la remplacer par une capture réelle dès qu'une sandbox Codex connectée est disponible.
- Élargir le port si besoin : `initialLines` doit recevoir `resumeId` et `cwd` ; `encode` doit pouvoir lire l'état retenu par `decode`.
- Vérifier sur une vraie sandbox : connexion Codex, politique d'approbation effective, arrivée des demandes d'approbation.
- Figer la version minimale de Codex supportée et des tests de contrat sur le schéma JSON généré.
