---
status: pending
---

# Instruction: Domaines bloqués dans la vue formatée

## Architecture projection

```txt
.
└── src/
    └── ui/
        ├── app/
        │   └── app.css ✏️
        └── features/
            ├── feed/
            │   ├── FeedView.tsx ✏️
            │   └── BlockedHostCard.tsx ✅
            └── terminal/
                ├── BlockedHosts.tsx ✏️
                ├── Terminal.tsx ✏️
                ├── use-agent-retry.ts ✅
                └── use-blocked-hosts.ts ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | session formatée ; l'agent tente `curl https://example.org` | 403 consigné par sbx | browser |
| Happy path | attendre la lecture du journal | une carte « example.org is blocked » apparaît parmi les demandes ouvertes, au même niveau qu'une permission, sans bannière | browser |
| Happy path | « Allow » avec « tell the agent to retry » cochée | règle limitée à la sandbox ; un message `[sandy] …` est envoyé comme message utilisateur dès que l'agent n'attend plus de permission | browser |
| Edge case | « Keep blocked » avec « Don't warn me again » | aucune règle créée ; l'hôte apparaît dans Settings > Ignored domains | browser |
| Edge case | l'allow échoue | message d'erreur dans la carte, rien envoyé à l'agent | browser |
| Edge case | session terminal | bannière actuelle inchangée | browser |

## Tasks to do

### `1)` Carte de domaine bloqué

> Le domaine bloqué devient une demande du fil.

1. Extraire de `BlockedHosts.tsx` la logique des actions et des cases (allow, keep, ignore, « tell the agent ») dans `use-blocked-hosts.ts` ; `BlockedHosts.tsx` (bannière) et `BlockedHostCard.tsx` (carte, présentation de `RequestCard`) n'en sont que deux rendus.
2. `FeedView.tsx` : les cartes de domaines bloqués rejoignent la pile des demandes ouvertes au-dessus du composer.

### `2)` Relance de l'agent

> Après autorisation, l'agent est prévenu par le fil.

1. Sortir de `Terminal.tsx` la file des hôtes autorisés (`retries`, `tellAgent`) dans `use-agent-retry.ts`, paramétré par la façon d'envoyer : collage + Entrée pour le terminal, `Reply` message pour le fil. `retryMessage` et `canTellAgent` restent la règle : rien n'est envoyé tant qu'une demande de l'agent est ouverte.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | les scénarios du Test Scope sont observés par l'utilisateur ; la vue terminal garde sa bannière |
| 2 | le message `[sandy]` n'est jamais envoyé pendant qu'une permission est ouverte |
