---
objective: "Une app sandy packagée détecte, télécharge, vérifie et installe la dernière release sur macOS, Windows et Linux, avec l'accord de l'utilisateur."
status: in-progress
---

# Plan: Mise à jour de sandy depuis l'app

Source: [`spec.md`](./spec.md), issue #115

## Phases

| #   | Phase        | File                         | Depends on |
| --- | ------------ | ---------------------------- | ---------- |
| 1   | Détecter et signaler | [`phase-1.md`](./phase-1.md) | none |
| 2   | Télécharger et installer | [`phase-2.md`](./phase-2.md) | 1 |
| 3   | Publier et essayer | [`phase-3.md`](./phase-3.md) | 2 |

## External sources

| URL   | What it settled   |
| ----- | ----------------- |
| https://www.electron.build/docs/features/auto-update | Lu par extraits de recherche seulement (403) : macOS doit être signé pour Squirrel.Mac, zip requis ; cibles NSIS, AppImage, deb |
| https://www.npmjs.com/package/electron-updater | Code de la 6.8.11 lu : avec `autoInstallOnAppQuit = false`, `MacUpdater` télécharge et vérifie le sha512 sans installer par Squirrel (il appelle quand même `setFeedURL`, à vérifier sur Mac avec notre signature) ; le chemin du zip arrive dans l'événement `update-downloaded` |

## Impact

| Category                                           | Verdict and evidence | Handled in         |
| -------------------------------------------------- | -------------------- | ------------------ |
| runtime | unverified : remplacement dans `/Applications` (protection des apps de macOS), Gatekeeper, NSIS et pkexec ne se testent pas dans la sandbox Linux ; script d'essai Mac et checklist | phase 3 |
| regression | medium : `before-quit` et l'arrêt du `pty-host` changent dans `main.ts` ; `quit-guard.test.ts` et `host-server.test.ts` couvrent ces zones, pas de phase filet | phase 2 |
| architecture | un port `AppUpdater` et son adapter, un use case à état dans `core`, un canal IPC `update:*` ; la règle de dépendance est inchangée | phase 1 |
| documentation | README (Release, Download), `architecture.md`, `deployment.md`, `desktop.md`, `design.md`, `codebase-map.md` | phase 3 |

## Rules

| Rule   | Why it applies |
| ------ | -------------- |
| `core` n'importe ni Electron ni Node (`architecture.md`) | la machine à états vit dans `core`, sans `electron-updater` |
| Réutiliser avant de construire (`architecture.md`) | `electron-updater` fait la détection, le téléchargement et la vérification sur les trois OS |
| Interface en anglais, tokens CSS, classes dans `app.css` (`design.md`) | nouvelle ligne de sidebar et section Settings |
| Le renderer ne fournit jamais d'adresse à ouvrir (`contracts/api.ts`) | le lien des releases est fixe, ouvert par le shell |

## Decisions

| Decision   | Why   |
| ---------- | ----- |
| `electron-updater` partout, sauf l'installation sur macOS | Squirrel.Mac exige une signature payante ; tout le reste est déjà fait et vérifié par la bibliothèque |
| Sur macOS, un script `sh` détaché fait l'échange par renommage, garde l'ancienne app et attend un signal de la nouvelle | une app ne peut pas se remplacer en tournant, et un échec ne doit jamais laisser l'utilisateur sans app |
| Mettre à jour arrête toujours les sessions, après accord | le `pty-host` tourne depuis le binaire remplacé : Windows le verrouille, et son protocole peut changer |
| Les deux architectures Mac sont packagées dans un seul job | `electron-builder` écrit alors un seul `latest-mac.yml` ; deux jobs s'écraseraient. Contrepartie : la release ne lance plus les tests sur un Mac Intel |
| Aucune source de mise à jour modifiable à l'exécution dans un build packagé | une variable d'environnement pourrait détourner la mise à jour ; les essais changent la source au moment du build |
