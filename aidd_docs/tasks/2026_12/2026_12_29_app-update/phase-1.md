---
status: done
---

# Instruction: Détecter et signaler

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── electron-builder.yml ✏️
├── package.json ✏️
├── pnpm-lock.yaml ✏️
└── src/
    ├── adapters/
    │   ├── preferences/
    │   │   └── json-file-preferences-store.test.ts ✏️
    │   └── updater/
    │       └── electron-updater/
    │           └── electron-app-updater.ts ✅
    ├── contracts/
    │   └── api.ts ✏️
    ├── core/
    │   ├── domain/
    │   │   ├── preferences.test.ts ✏️
    │   │   ├── preferences.ts ✏️
    │   │   └── update-state.ts ✅
    │   ├── ports/
    │   │   └── app-updater.ts ✅
    │   └── use-cases/
    │       ├── update-app.test.ts ✅
    │       └── update-app.ts ✅
    ├── shell/
    │   └── electron/
    │       ├── ipc/
    │       │   ├── preferences.ts ✏️
    │       │   └── update.ts ✅
    │       ├── main.ts ✏️
    │       └── preload/
    │           └── index.ts ✏️
    └── ui/
        ├── app/
        │   ├── App.tsx ✏️
        │   └── app.css ✏️
        └── features/
            ├── sessions/
            │   └── Sidebar.tsx ✏️
            ├── settings/
            │   └── SettingsPage.tsx ✏️
            └── update/
                ├── UpdateNotice.tsx ✅
                ├── UpdateSettings.tsx ✅
                ├── update-text.test.ts ✅
                ├── update-text.ts ✅
                └── use-update.ts ✅
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Faux `AppUpdater` en mémoire | état initial `idle` | system |
| Happy path   | Vérification auto, version plus récente | état `available` avec le numéro | system |
| Edge case    | Vérification auto hors ligne | aucun changement d'état visible | system |
| Edge case    | Vérification manuelle hors ligne | état `failed` avec un message | system |
| Edge case    | Vérification manuelle, déjà à jour | état `up-to-date` | system |
| Edge case    | Vérification auto après l'échec d'une mise à jour | l'échec et son lien restent | system |
| Edge case    | Préférence désactivée, tick automatique | aucune recherche ne part | system |
| Edge case    | Vérification pendant un téléchargement ou une mise à jour prête | ignorée, l'état ne recule pas | system |
| Edge case    | Fichier de préférences sans la nouvelle clé | vérification automatique active | system |

## Wireframe

```txt
┌───────────────┬─────────────────────────────────┐
│ (1) Projects  │ (3) Settings                    │
│               │  Notifications …                │
│               │  Updates                        │
│               │   Sandy 1.5.0  [Check]          │
│               │   (4) status · link             │
│ (2) Update    │   [x] Check automatically       │
│ Settings      │  Ignored domains …              │
└───────────────┴─────────────────────────────────┘
```

1. Projects: inchangé.
2. Update: une ligne, présente seulement quand une mise à jour existe.
3. Settings: page existante, avec une section « Updates ».
4. Status: résultat de la recherche, et lien de téléchargement en cas d'échec.

## Tasks to do

### `1)` Port, état et use case

> Une machine à états pure, seule à décider ce que l'utilisateur voit

1. `UpdateState` : `idle`, `checking`, `up-to-date`, `available`, `downloading`, `ready`, `installing`, `failed` ; version quand elle est connue.
2. Port `AppUpdater` : `check()`, `download(onProgress)`, `install()`.
3. `UpdateApp.check({ manual })` : un échec automatique revient à l'état précédent, un échec manuel passe à `failed`. Un check automatique ne remplace jamais l'échec d'une mise à jour (`failed` avec une version) ; après une recherche ratée, il continue. Un check ne chevauche ni un autre, ni un téléchargement, ni une mise à jour prête.

### `2)` Adapter de détection

> `electron-updater` derrière le port

1. Ajouter `electron-updater` 6.8.11 en dépendance exacte ; `publish: github` (`Crocogiciel-Studio/sandy`) dans `electron-builder.yml`.
2. Le paquet est en CommonJS et `autoUpdater` est un accès paresseux : `import electronUpdater from 'electron-updater'`, puis `electronUpdater.autoUpdater` lu seulement dans une app packagée (un import nommé plante au lancement, sans erreur de build).
3. `autoDownload` et `autoInstallOnAppQuit` à `false`. Le résultat vient des promesses ; l'événement `error` est écouté et journalisé, il ne décide pas de l'état hors installation.
4. Non packagée, l'app refuse avec « Updates only work in an installed Sandy. »

### `3)` Préférence et IPC

> Recherche au lancement puis toutes les 24 h, désactivable

1. `checkForUpdates: boolean`, vraie par défaut, avec son setter.
2. `update:state`, `update:check`, `update:open-releases` et l'événement `update:changed`. L'adresse des releases est une constante.

### `4)` Interface

> Une ligne discrète et une section Settings

1. `UpdateNotice` au-dessus de « Settings », `UpdateSettings` dans la page.
2. Les textes sont produits par `update-text.ts`, pur et testé.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1 | Chaque scénario du tableau passe avec un faux adapter |
| 2 | `pnpm build` réussit et l'app non packagée ne contacte jamais GitHub |
| 3 | Décocher la case empêche toute recherche automatique ; la recherche manuelle marche encore |
| 4 | Sans mise à jour, la sidebar est identique à aujourd'hui ; avec, le numéro de version est affiché |
