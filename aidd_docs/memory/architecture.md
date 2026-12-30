# Architecture

## Stack

- TypeScript partout, sur Electron : une seule langue pour l'UI et le process principal, et le Chromium embarqué donne un rendu identique sur macOS, Windows et Linux.
- React + Vite (`electron-vite`) pour l'UI, xterm.js pour les terminaux.
- `node-pty` pour les PTY, dans un processus détaché (`pty-host`) qui survit à l'app.
- pnpm comme gestionnaire de paquets.

## How it fits together

```mermaid
flowchart LR
  UI["UI (React + xterm.js)"] -->|API IPC typée| SHELL["Shell Electron"]
  SHELL --> UC
  subgraph CORE["Cœur (TS pur)"]
    UC[Use cases] --> DOM[Domaine]
    UC --> PORTS{{Ports}}
  end
  ADP[Adapters] -.implémentent.-> PORTS
  ADP --> CLI[[sbx CLI]]
  ADP --> PTYH["PTY host (processus détaché, socket)"] --> CLI
```

## Key decisions

- **`sbx` est la seule source de vérité.** sandy ne refait rien de ce que fait `sbx` : pas de base de données, pas de trousseau OS, pas d'état de sandbox en cache durable. Les secrets passent par `sbx secret`.
- **Ports & adapters (hexagonal léger).** `src/core` est du TS pur : il n'importe ni Electron, ni Node, ni `sbx`. Chaque techno remplaçable (sandbox, PTY, installeur) passe par un port. La règle de dépendance pointe toujours vers `core`, et un lint de frontières la vérifie.
- **Les ports partent des besoins réels**, pas d'une abstraction « sandbox générique » imaginée. On les élargit quand une deuxième implémentation apparaît.
- **Electron plutôt que Tauri ou Wails** : CDP natif pour l'inspecteur v2, Linux fiable, tout en TS. La RAM (plancher Chromium) est acceptée parce que marginale face aux microVMs `sbx`. Objectif : une RAM maîtrisée (un seul renderer, aperçu chargé à la demande).
- **Réutiliser avant de construire** : avant chaque fonctionnalité, chercher une brique open source maintenue à intégrer.
- **Sécurité Electron** : `contextIsolation`, `sandbox`, pas de `nodeIntegration`. Le renderer ne voit que l'API exposée par le preload.
- **Vue formatée : l'agent parle son protocole structuré, pas un écran.** `sbx run -d` crée ou redémarre la sandbox (kits compris), puis `sbx exec -i -w <projet> <sandbox> <agent> …` tourne en tubes, sans PTY (un PTY tronque les lignes longues et fait l'écho de l'entrée). Le port `AgentProtocol` ouvre un codec à état par session : Claude en `stream-json` avec `--permission-prompt-tool stdio`, Codex en `app-server`. Pas d'Agent SDK.
- **Le décodage se fait dans le process principal** (`ipc/feed.ts`) : l'UI reçoit des `FeedEvent` typés et répond par `feed:send`, validé par `parseReply`. L'IPC terminal refuse les sessions à tubes.
- **Les sessions survivent à l'app.** Le `pty-host` est le binaire Electron lancé en Node (`ELECTRON_RUN_AS_NODE`, `detached`), joint par socket Unix (tube nommé sous Windows) avec un jeton et une version de protocole. Il garde l'écran de chaque session (`@xterm/headless` + `addon-serialize`) pour le rejouer à la reconnexion, et s'arrête seul sans session ni client (30 s) ou sur `shutdown`. Une session à tubes n'a pas d'écran : l'hôte journalise chaque ligne écrite et lue, bornée en octets (les plus anciennes tombent, `truncated`, sauf les 64 premières qui portent la poignée de main), sans comprendre le protocole.
- **Mise à jour : `electron-updater` partout, sauf l'installation sur macOS.** Squirrel.Mac exige une signature payante : sur macOS, un script `sh` détaché (`build/swap-mac-app.sh`) remplace l'app une fois sandy quitté, et remet l'ancienne si la nouvelle ne démarre pas. L'état vit dans le use case `UpdateApp`. La source des mises à jour est figée au packaging, jamais modifiable à l'exécution. Détail : `desktop.md`.

## Gotchas

- Le `pty-host` est un processus long : un changement de forme d'un message exige de monter `PROTOCOL_VERSION` (`hello` et `shutdown` ne changent jamais, pour qu'une version puisse en arrêter une autre). Un hôte d'une autre version n'est jamais piloté, seulement arrêté sur demande.
- Rattacher une session à tubes rejoue tout son journal, entrées comprises, dans un codec neuf : c'est ainsi qu'on sait quelles demandes restent ouvertes. Un codec ne doit dépendre que des lignes qu'il a vues.
- Son environnement vient du client à chaque `open` (PATH compris), pas du sien : il a été lancé il y a peut-être des jours.
- `sbx` n'exige plus Docker Desktop : l'onboarding détecte `sbx`, pas Docker Desktop.
- Aucune commande sandbox ne marche sans `sbx login` : la connexion Docker fait partie de l'onboarding.
- `sbx` change vite, avec des breaking changes fréquents, et ses formats JSON ne sont pas documentés : l'adapter `sbx` fige ces formats par des tests de contrat, et sandy vérifie la version via `sbx version --json` au démarrage.
- Les kits des sandboxes Claude et Codex vivent dans `kits/`, livrés avec l'app et tous en v3 : `sbx` ne compose pas un kit v1/v2 avec un v3 (0.49.2 perdait ses fichiers sans erreur). Ils visent les images des kits publiés `docker.io/sbx/claude` et `docker.io/sbx/codex` (Debian 13, sans `node`, d'où le kit `node`), qui suivent `latest` : elles peuvent changer sans nous.
- Le catalogue des kits (agents, dépendances) est dans l'adapter `sbx` (`kits.ts`) : sans choix, tous les kits de l'agent ; une liste vide, aucun ; un kit inconnu est refusé avant de lancer `sbx`. La barre d'état est réservée à Claude. L'accès à `github.com` (`git push`) vient du kit `network` : celui de Claude ne l'autorise pas.
- Le kit `aidd` déclare `integrates: ["claude", "codex"]` : ses hooks passent après ceux de l'agent (celui de Codex réécrit `~/.codex/config.toml`), sans échouer quand l'un des deux est absent, ce que ferait `requires`.
- Le `fetch` de Node ignore `HTTP(S)_PROXY` sans `NODE_USE_ENV_PROXY=1` : à poser dans tout hook qui télécharge avec Node.
- Un hook de kit v3 ne voit que les variables listées dans son `env`. `agent-context` se déclare en `@1` et `@2`, tous deux optionnels, comme le kit `claude`.
- `sbx` lancé hors terminal a son stdin fermé : une question de sa part échoue tout de suite au lieu d'attendre une réponse impossible (`--no-input` n'existe pas en 0.49.2).
- `create` et `cp` n'ont pas de `--json` : sandy fixe toujours `--name`, se fie au code de sortie, puis relit `sbx ls --json`. Pas de flux d'événements : les 403 se détectent en interrogeant `sbx policy log --json`. Détail : `aidd_docs/backlog/spikes/sbx-cli-drivability.md`.
- Le projet est dans la sandbox au même chemin absolu, monté (défaut) ou cloné (`sbx run --clone`, fixé à la création, sans effet ensuite). Monté, seuls les fichiers hors projet ont besoin de `sbx cp` ; cloné, aussi les fichiers du projet absents du clone (ignorés ou non commités).
- Une sandbox clonée se reconnaît au remote `sandbox-<nom>` que `sbx` écrit dans le `.git/config` du dépôt hôte et retire à `sbx rm` : sandy lit ce fichier, sans lancer `git` ni mémoriser le mode. Toute lecture impossible vaut « montée ».
- Non vérifié avec un vrai `sbx` connecté : la création avec `--clone`, `sbx run -d` sur un clone existant, un projet qui est un sous-dossier de son dépôt.
- `app-server` de Codex est expérimental, sans version de protocole négociée, et le codec n'a pas été vérifié contre un vrai Codex connecté (`aidd_docs/backlog/spikes/codex-structured-protocol.md`).
- Les demandes de permission n'arrivent que si l'agent en émet : la vue formatée hérite du mode de la sandbox, comme le terminal (décision : la sandbox fait foi). Par défaut, `sbx` lance Claude en `bypassPermissions`, donc aucune carte de permission ; les questions (AskUserQuestion) passent quand même par l'hôte (à confirmer dans l'app). `sbx exec -i` est vérifié sur Mac avec `scripts/probe-formatted-session.sh`.
- Des éditeurs et apps se branchent sur une sandbox en SSH (`sbx setup ssh`) : c'est l'alternative de référence face à sandy (voir `aidd_docs/product/sandy.md`).
