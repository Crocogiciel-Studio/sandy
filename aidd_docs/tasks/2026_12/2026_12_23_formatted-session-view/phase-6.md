---
status: pending
---

# Instruction: Codex : spike puis codec

## Architecture projection

```txt
.
├── aidd_docs/
│   └── backlog/
│       └── spikes/
│           └── codex-structured-protocol.md ✅
└── src/
    ├── adapters/
    │   ├── agent-protocol/
    │   │   └── codex/
    │   │       ├── __fixtures__/
    │   │       │   └── app-server.jsonl ✅
    │   │       ├── codex-app-server.ts ✅
    │   │       └── codex-app-server.test.ts ✅
    └── shell/
        └── electron/
            └── main.ts ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | doc officielle et source de `openai/codex` (`codex app-server`, `codex exec --json`) | sources lues | cli |
| Happy path | spike conclu « pilotable » | le codec décode texte, commandes, diffs, demandes d'approbation, fin de tour, et encode message et approbation | system |
| Happy path | session Codex en vue formatée | même parcours que Claude (phase 4) | browser |
| Edge case | spike conclu « non pilotable proprement » | aucun codec ; Codex n'offre pas la vue formatée ; la raison est dans le spike | system |

## Tasks to do

### `1)` Spike

> Savoir si Codex se pilote en conversation structurée.

1. Lire la doc et le code du protocole `app-server` (JSON-RPC sur stdio : démarrer un fil, un tour, notifications d'items, demandes d'approbation) ; écrire `codex-structured-protocol.md` avec verdict et sources.

### `2)` Codec Codex (si pilotable)

> Codex rejoint le fil.

1. `codex-app-server.ts` implémente `AgentProtocol` ; la poignée de main JSON-RPC passe par `initialLines()`, que le shell écrit à l'ouverture de la session.
2. Enregistrement dans `main.ts` (l'argv vient de `args()`, `streamCommand` ne change pas).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | le spike donne un verdict sourcé |
| 2 | la fixture se décode et s'encode comme attendu, ou le spike justifie l'absence de codec |
