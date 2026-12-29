---
status: pending
---

# Instruction: Publier et essayer

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── .github/
│   └── workflows/
│       └── release.yml ✏️
├── .gitignore ✏️
├── README.md ✏️
├── aidd_docs/
│   └── memory/
│       ├── architecture.md ✏️
│       ├── codebase-map.md ✏️
│       ├── deployment.md ✏️
│       ├── design.md ✏️
│       └── desktop.md ✏️
└── scripts/
    └── try-update-mac.sh ✅
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | `pnpm build` | `out/` à jour | cli |
| Happy path   | Packager Linux avec `--publish never` | `latest-linux*.yml` présent, avec l'AppImage, le deb et leur sha512 | cli |
| Edge case    | Packager les deux architectures Mac en une commande | un seul `latest-mac.yml` avec les deux zips | cli |
| Edge case    | Un fichier de métadonnées manque | la release n'est pas créée | system |
| Teardown     | Supprimer `dist/` du worktree | aucun reste | cli |

## Tasks to do

### `1)` Workflow de release

> Publier ce que l'updater lit

1. Un seul job macOS, `--mac --arm64 --x64`.
2. Joindre `latest*.yml` et `*.blockmap` ; avant `gh release create`, exiger `latest.yml`, `latest-mac.yml`, `latest-linux.yml` et `latest-linux-arm64.yml`.

### `2)` Essai sur Mac

> Tester le cycle complet sans release publique

1. `try-update-mac.sh` package deux versions vers une source `http://localhost`, sert la seconde et ouvre la première depuis un dossier modifiable. Il refuse de démarrer si Sandy ou son `pty-host` tourne : l'essai partage le même userData, et arrêterait de vraies sessions.
2. Options pour servir un zip altéré et pour une nouvelle version qui ne démarre pas.

### `3)` Documentation et contrôles

> Mémoire et README à jour

1. Mettre à jour les fichiers listés.
2. Lancer `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` (`CONTRIBUTING.md`).

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1 | Chaque OS et architecture livrés figurent dans un fichier de métadonnées joint à la release |
| 2 | Le script se termine sur une app prête à se mettre à jour, avec les étapes à suivre affichées |
| 3 | Les quatre commandes passent |
