# Challenge: vue de session formatée (branche feat/108-formatted-session-view)

## Round 1

Aim: un dev qui découvre les agents mène une tâche de bout en bout avec Claude Code (et Codex) dans sandy, sans terminal, en voyant ce que l'agent attend de lui.

### Deal breakers

- None

### To decide

- Un nouveau venu n'obtient jamais la vue formatée sans savoir qu'elle existe : la valeur par défaut est `terminal`, evidence `src/core/domain/preferences.ts:13` (`defaultView: 'terminal'`) → la vue formatée doit-elle être le défaut pour les agents qui la supportent, le terminal restant au choix ?
- Rien ne permet d'arrêter l'agent en cours de tour dans la vue formatée : aucune `Reply` d'interruption, evidence `grep -rn interrupt src` ne trouve que deux commentaires du codec Codex ; seule la fermeture de la session (qui tue l'agent) arrête un agent qui part dans la mauvaise direction ou une demande Codex à laquelle sandy ne sait pas répondre (`codex-app-server.ts:281`) → ajoute-t-on un bouton « Stop » (Claude : `control_request` `interrupt`, Codex : `turn/interrupt`) avant le merge ?
- Les demandes de permission peuvent n'arriver jamais, ou arriver alors que la vue terminal n'en montre pas : sandy lance `claude` lui-même via `sbx exec` au lieu du lancement de l'agent par `sbx run`, donc le mode de permission peut différer d'une vue à l'autre, evidence `aidd_docs/memory/architecture.md` (gotcha « non vérifié sur une vraie sandbox ») et `scripts/probe-formatted-session.sh` non encore lancé → la sonde sur Mac tranche ; si les deux vues diffèrent, laquelle fait foi ?

### Suggestions

- Les 64 premières lignes épinglées du journal comptent dans la borne sans pouvoir tomber : une première sortie énorme fait dépasser les 32 Mo, evidence `src/pty-host/transcript.ts:30-35` → ne compter dans la borne que les lignes après les 64 premières, ou plafonner leur taille.
- Le premier essai réel portera sur tout d'un coup (sandbox, Electron, Claude) → lancer d'abord `scripts/probe-formatted-session.sh` : il isole `sbx exec -i` et le mode de permission avant de juger l'UI.

### Holds

- Entrée hostile du renderer vers stdin de l'agent : `parseReply` refuse les clés en trop et les objets non plats, l'encodage passe par `JSON.stringify` (pas d'injection de ligne), « Allow » renvoie l'entrée gardée par le codec ; `terminal:write` refuse les sessions à tubes.
- Entrelacement live / historique au rattachement : l'hôte retient les lignes live derrière `history`, l'UI met les événements en tampon jusqu'à la réponse d'`attach`.
- Troncature du journal : la poignée de main (init Claude, `thread/start` Codex) est épinglée, le rejeu garde l'identifiant de conversation.
- Régression de la vue terminal : chemin inchangé quand `view` manque ou vaut `terminal`, tests existants verts (363 tests, `pnpm test`).

## Round 2

Aim: un dev qui découvre les agents mène une tâche de bout en bout avec Claude Code (et Codex) dans sandy, sans terminal, en voyant ce que l'agent attend de lui.

### Deal breakers

- None

### To decide

- Vue par défaut toujours `terminal` : un nouveau venu ne découvre pas la vue formatée, evidence `src/core/domain/preferences.ts:13` → la vue formatée devient-elle le défaut pour Claude et Codex ?
- Aucun moyen d'interrompre un tour dans la vue formatée, evidence `grep -rn interrupt src` (commentaires seulement) → ajoute-t-on « Stop » avant le merge ?

### Suggestions

- None

### Holds

- `sbx exec -i` fait tourner Claude en stream-json dans une vraie sandbox : la sonde a reçu `init` et `result`, sans demande de permission (`scripts/probe-formatted-session.sh` sur Mac). Le mode de permission vient de la sandbox (`bypassPermissions` par défaut) ; décision de l'utilisateur : la sandbox fait foi, comme en vue terminal.
