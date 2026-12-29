---
status: pending
---

# Instruction: Télécharger et installer

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── electron-builder.yml ✏️
├── build/
│   └── swap-mac-app.sh ✅
└── src/
    ├── adapters/
    │   ├── terminal/
    │   │   └── node-pty/
    │   │       ├── host-server.test.ts ✏️
    │   │       └── node-pty-terminal.ts ✏️
    │   └── updater/
    │       └── electron-updater/
    │           ├── electron-app-updater.ts ✏️
    │           ├── mac-app-swap.test.ts ✅
    │           └── mac-app-swap.ts ✅
    ├── contracts/
    │   └── api.ts ✏️
    ├── core/
    │   └── use-cases/
    │       ├── update-app.test.ts ✏️
    │       └── update-app.ts ✏️
    ├── shell/
    │   └── electron/
    │       ├── ipc/
    │       │   └── update.ts ✏️
    │       ├── main.ts ✏️
    │       ├── preload/
    │       │   └── index.ts ✏️
    │       ├── quit-guard.test.ts ✏️
    │       └── quit-guard.ts ✏️
    └── ui/
        └── features/
            └── update/
                ├── UpdateNotice.tsx ✏️
                ├── UpdateSettings.tsx ✏️
                ├── update-text.test.ts ✏️
                └── update-text.ts ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Faux bundles `.app` et fausses commandes `open` et `pkill` dans un dossier temporaire | l'ancienne app est en place | system |
| Happy path   | Le script tourne, la nouvelle app retire le signal | nouvelle app en place, ancienne supprimée | cli |
| Edge case    | La nouvelle app ne retire pas le signal à temps | ancienne app remise en place et relancée, échec signalé au lancement | cli |
| Edge case    | L'échange échoue (dossier non modifiable) | ancienne app intacte et relancée, échec noté | cli |
| Edge case    | sandy ne quitte pas | rien n'est échangé | cli |
| Edge case    | Chemin avec espaces et apostrophe | même résultat que le cas nominal | cli |
| Edge case    | App lancée depuis un `.dmg`, une copie translocalisée ou un dossier non modifiable | échec avec lien, avant tout téléchargement | system |
| Edge case    | Empreinte fausse | état `failed`, rien d'installé | system |
| Edge case    | Sessions en cours, annuler | sessions intactes, état `ready` | system |
| Teardown     | Supprimer le dossier temporaire | aucun reste | system |

## Tasks to do

### `1)` Téléchargement

> Progression, vérification, puis prêt

1. `UpdateApp.download()` : `available` ou `failed` avec version → `downloading` → `ready` ; toute erreur → `failed` avec la version. L'adapter refait un check quand il n'en a pas dans ce lancement (reprise après un échec noté).
2. Sur macOS, refuser avant de télécharger si l'emplacement ne permet pas l'échange ; après téléchargement, extraire avec `ditto` dans `.sandy-update/` à côté de l'app, puis vérifier l'identifiant et la version du bundle.

### `2)` Échange sur macOS

> L'ancienne app reste récupérable jusqu'au démarrage de la nouvelle

1. `swap-mac-app.sh`, livré hors asar et copié hors du bundle avant d'être lancé : attendre la sortie de sandy, renommer l'ancienne, placer la nouvelle, ouvrir, attendre 120 s que le signal disparaisse. Il vise le bundle par son chemin complet, jamais par son nom.
2. Signal retiré : supprimer l'ancienne. Sinon : arrêter la nouvelle, remettre l'ancienne, laisser le signal, la rouvrir.
3. Le signal est un seul fichier du dossier userData, sur les trois OS : la version visée, écrite juste avant d'installer. Fenêtre chargée, sandy le retire ; s'il nomme une autre version que la sienne, la mise à jour a échoué : état `failed` avec le lien. C'est aussi ainsi que se voit un installeur Windows ou une AppImage qui échoue après la sortie de sandy.

### `3)` Installation et sessions

> Aucun arrêt sans accord

1. `updatePrompt(running)` : « Stop sessions and update » ou « Cancel », annuler par défaut ; aucun dialogue sans session.
2. `NodePtyTerminal.stopHost()` attend la fin de l'hôte, comme `stopForeignHost`.
3. Installer sans repasser par le dialogue de sortie ; Windows et Linux par `quitAndInstall(true, true)`, après `releaseSingleInstanceLock()` : la nouvelle AppImage démarre avant la sortie de l'ancienne. Si l'installation échoue avant la sortie (deb, remplacement de l'AppImage, préparation sur Mac), le verrou est repris, le signal retiré, l'app reste ouverte, refermer la fenêtre la masque de nouveau, et l'état devient `failed`.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1 | La progression s'affiche ; un fichier altéré ou un mauvais bundle ne passe jamais à `ready` |
| 2 | Tous les scénarios du script passent en le lançant vraiment avec `sh` (ignorés sous Windows, où la CI lance aussi les tests) |
| 3 | Annuler ne ferme aucune session ; accepter arrête l'hôte avant l'installation |
