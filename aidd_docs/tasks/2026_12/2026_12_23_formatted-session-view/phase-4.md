---
status: pending
---

# Instruction: UI : choix de vue et vue formatée

## Architecture projection

```txt
.
├── package.json ✏️
└── src/
    └── ui/
        ├── index.html ✏️
        ├── app/
        │   ├── App.tsx ✏️
        │   └── app.css ✏️
        └── features/
            ├── sessions/
            │   ├── LaunchSession.tsx ✏️
            │   └── session-state.ts ✏️
            ├── settings/
            │   └── SettingsPage.tsx ✏️
            └── feed/
                ├── FeedView.tsx ✅
                ├── FeedItem.tsx ✅
                ├── FileDiff.tsx ✅
                ├── RequestCard.tsx ✅
                ├── Composer.tsx ✅
                ├── open-feed.ts ✅
                ├── line-diff.ts ✅
                └── line-diff.test.ts ✅
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | sandy lancé avec `sbx` connecté, vue par défaut `formatted` dans Settings | réglage enregistré | browser |
| Happy path | lancer une nouvelle sandbox en vue formatée | « Preparing sandbox… » pendant `prepare`, puis le fil | browser |
| Happy path | « New sandbox » sur un projet avec `claude`, envoyer une demande | la vue formatée s'ouvre sans terminal ; la réponse s'affiche en markdown rendu ; chaque outil appelé apparaît, repliable ; un `Edit` montre un diff | browser |
| Happy path | l'agent demande une permission | point d'état `attention`, carte avec la commande et « Allow » / « Deny » ; « Deny » empêche l'action | browser |
| Happy path | l'agent pose une question | carte avec les options en boutons et un champ libre ; la réponse relance l'agent | browser |
| Edge case | vue `formatted` choisie pour `gemini` | la case n'est pas proposée ; la session s'ouvre en terminal | browser |
| Edge case | fermer la fenêtre, quitter avec « Keep running », relancer | la session revient avec tout son fil et ses demandes encore ouvertes (un historique tronqué l'indique en tête) | browser |
| Edge case | fenêtre sans focus sur la session, l'agent finit son tour | notification « Your turn » | browser |
| Edge case | vue `terminal` | session identique à aujourd'hui | browser |

## Wireframe

```txt
┌──────────────┬──────────────────────────────────────────────┐
│ (1) Sidebar  │ (2) En-tête : ● nom · projet · état           │
│  New sandbox ├──────────────────────────────────────────────┤
│  projet      │ (3) Fil                                       │
│   ● session  │   (4) Toi : « ajoute un test… »               │
│              │   (5) Agent : markdown rendu                  │
│              │   (6) ▸ Bash  pnpm test          ✓            │
│              │   (7) ▾ Edit  src/foo.ts                      │
│              │        - ancienne ligne                       │
│              │        + nouvelle ligne                       │
│              │ ┌──────────────────────────────────────────┐ │
│              │ │ (8) Demande : Bash « rm -rf dist »        │ │
│              │ │     [Deny]  [Allow]                        │ │
│              │ └──────────────────────────────────────────┘ │
│              ├──────────────────────────────────────────────┤
│  Settings    │ (9) Composer : message…            [Send]    │
└──────────────┴──────────────────────────────────────────────┘
```

1. Sidebar : inchangée, le point suit l'état du fil.
2. En-tête : celui du terminal (nom, projet, état), frontière `--isolated`.
3. Fil : défile seul, colle au bas tant que l'utilisateur n'est pas remonté.
4. Message de l'utilisateur : discret, aligné comme le reste (pas de bulles).
5. Texte de l'agent : markdown rendu (titres, listes, code en Commit Mono, tableaux).
6. Appel d'outil : une ligne, repliée, avec son résultat au dépliage et l'échec signalé.
7. Modification de fichier : diff ligne à ligne, déplié par défaut.
8. Demande ouverte : épinglée au-dessus du composer, bordure `--attention`, boutons au clavier.
9. Composer : Entrée envoie, Maj+Entrée ajoute une ligne ; glisser-déposer et coller une image comme dans le terminal.

## Tasks to do

### `1)` Choix de vue

> On choisit la vue à l'ouverture, avec un défaut dans Settings.

1. `SettingsPage.tsx` : section « Session view » (Terminal / Formatted).
2. `LaunchSession.tsx` : choix « View » pré-rempli par le défaut, proposé seulement pour les agents de `session.formattedAgents()` ; état « Preparing sandbox… » pendant le démarrage.
3. `App.tsx` : `OpenSession` devient une union terminal / formatée ; `open`, restauration (`listLive`), `close` et `attach` depuis la page projet gèrent les deux.

### `2)` Vue formatée

> Lire, suivre et répondre à l'agent sans terminal.

1. `pnpm add react-markdown remark-gfm diff` ; vérifier que la CSP de `index.html` reste suffisante (pas d'`eval`) et que les liens n'ouvrent rien (navigation déjà bloquée par `main.ts`).
2. `open-feed.ts` : comme `openTerminal`, s'abonne avant `start`/`attach`, rejoue l'historique, applique `reduceFeed` côté UI (copie dans `contracts` si besoin) et remonte activité et fin.
3. `FeedView.tsx`, `FeedItem.tsx`, `FileDiff.tsx` (via `line-diff.ts`), `RequestCard.tsx`, `Composer.tsx` selon le wireframe ; tokens uniquement, classes dans `app.css`.
4. `session-state.ts` : l'activité du fil alimente le même `SessionState`, donc point d'état, sidebar et notifications sans changement.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | une nouvelle session suit le défaut de Settings ; un agent sans protocole s'ouvre en terminal |
| 2 | les scénarios du Test Scope sont observés par l'utilisateur sur Mac ; `line-diff.test.ts` passe ; `pnpm build` passe |
