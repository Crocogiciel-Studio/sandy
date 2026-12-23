---
status: done
---

# Instruction: Sessions « pipe » dans le pty-host

## Architecture projection

```txt
.
└── src/
    ├── contracts/
    │   └── pty-messages.ts ✏️
    ├── core/
    │   └── ports/
    │       └── terminal-provider.ts ✏️
    ├── adapters/
    │   └── terminal/
    │       └── node-pty/
    │           ├── node-pty-terminal.ts ✏️
    │           └── host-server.test.ts ✏️
    └── pty-host/
        ├── host.ts ✏️
        ├── host.test.ts ✏️
        ├── server.ts ✏️
        └── transcript.ts ✅
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | hôte de test avec une commande `node -e` qui fait écho ligne à ligne de stdin vers stdout | hôte prêt | system |
| Happy path | ouvrir une session `pipe`, écrire deux lignes | deux événements de ligne sortante, dans l'ordre, sans `\r` ni découpage | system |
| Happy path | se rattacher à la session après coup | l'historique contient les lignes entrantes et sortantes, dans l'ordre, marquées par leur sens ; les lignes suivantes n'arrivent qu'après lui | system |
| Edge case | une ligne de plus de 64 Ko | reçue entière | system |
| Edge case | journal au-delà de sa limite d'octets | la session continue ; l'historique rejoué commence par un marqueur `truncated` puis les lignes les plus récentes | system |
| Edge case | le processus écrit sur stderr puis sort avec 1 | `exit` avec le code 1 ; stderr est gardé comme lignes `err` | system |
| Edge case | session pty existante | comportement inchangé (tests existants verts) | system |
| Edge case | client d'un autre protocole | il n'est jamais piloté (`PROTOCOL_VERSION` = 2) | system |

## Tasks to do

### `1)` Protocole

> Le pty-host sait ouvrir une session à tubes et la rejouer.

1. `pty-messages.ts` : `open` gagne `kind?: 'pty' | 'pipe'` (défaut `pty`) ; nouveaux messages hôte `line` (`id`, `stream: 'out' | 'err'`, `line`) et `history` (`id`, `entries: {stream: 'in'|'out'|'err', line}[]`) ; `SessionInfo` gagne `kind`. `PROTOCOL_VERSION = 2`.
2. Pour une session `pipe`, `write` porte une ligne complète (sans `\n`), écrite avec `\n` sur stdin et journalisée `in`.

### `2)` Hôte

> Un processus à tubes vit dans le pty-host comme un PTY.

1. `host.ts` : `open` avec `kind: 'pipe'` lance `child_process.spawn` (même résolution d'exécutable, même env et PATH que le PTY) ; découpe stdout et stderr en lignes (`\n`, `\r` final retiré) ; `resize` est ignoré ; `close` tue le processus.
2. `transcript.ts` : journal borné en octets (32 Mo par défaut, réglable pour les tests : l'hôte garde celui de chaque session, en UTF-16). Les 64 premières lignes (la poignée de main, dont l'id de fil de Codex et l'init de Claude) ne tombent jamais ; au-delà de la borne, les plus anciennes lignes suivantes tombent et l'historique le signale (`truncated: true`), pour que la vue l'affiche au lieu de prétendre au fil complet. Les sorties d'outils volumineuses sont la principale source : la limite est large pour couvrir une longue session.
3. `server.ts` : `attach` d'une session `pipe` répond `history` au lieu de `snapshot`, avec la même garantie d'ordre (les lignes en direct attendent derrière).

### `3)` Adapter et port

> Le process principal ouvre et rattache une session à tubes.

1. `terminal-provider.ts` : `TerminalOptions.kind?`, `LiveTerminal.kind`, `attach` renvoie l'écran ou l'historique (union discriminée), `onLine(listener(id, stream, line))`.
2. `node-pty-terminal.ts` : relaie `line` et `history`, mêmes règles de `bound` que `data`/`snapshot`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | un hôte v1 en cours d'exécution est vu comme `foreign` par l'app v2 |
| 2 | les scénarios pipe du Test Scope passent dans `host.test.ts` et `host-server.test.ts` |
| 3 | `pnpm typecheck`, `pnpm lint`, `pnpm test` passent ; les sessions terminal se comportent comme avant |
