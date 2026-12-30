# Design

## System

- Interface en anglais uniquement, pas d'i18n : libellés, erreurs du shell et des adapters, `aria-label`, infobulles. Seule `aidd_docs/` reste en français.
- UI React dans `src/ui`, découpée par feature.
- Sandbox-first, calme, peu encombré : le terminal est l'élément principal, le reste s'efface. Le seul signal visuel fort est la frontière de la session, dont la couleur dit l'état.
- Tokens CSS dans `src/ui/app/theme.css` (sombre par défaut, clair selon le système). Aucune couleur en dur dans les composants : `var(--...)`.

## Tokens

| Token | Rôle |
| ----- | ---- |
| `--bg`, `--surface`, `--line` | fond, surfaces (sidebar, palette), séparateurs |
| `--text`, `--text-muted` | texte principal, secondaire |
| `--isolated` | session en cours dans sa sandbox (jamais décoratif) |
| `--attention` | une action est attendue (autorisation réseau, 403) |
| `--you` | les mots de l'utilisateur : ses messages, le focus du compositeur |
| `--danger` | erreurs uniquement ; une sandbox arrêtée est en gris, pas en couleur |
| `--term-*` | les 16 couleurs ANSI du terminal, lues par `terminal-theme.ts` |

## Typography

- UI : Instrument Sans (400, 500, 600). Terminal : Commit Mono (400, 700). Polices OFL embarquées via `@fontsource` (l'app est hors ligne, CSP `font-src 'self'`).
- Sentence case partout, pas de majuscules d'étiquette.

## Components

- Terminal : xterm.js avec l'addon WebGL, et repli sur le renderer DOM si le contexte WebGL est perdu. Son thème est dérivé des tokens et suit le thème du système.

- Vue formatée (`ui/features/feed`) : pas un chat, une suite de demandes et de réponses, à trois niveaux de lecture. La demande de l'utilisateur (teinte `--you`), la réponse de l'agent en markdown (`react-markdown` + `remark-gfm`, 15 px, pleine largeur), et entre les deux le travail replié. Compositeur en bas (fichiers glissés et images collées deviennent des chemins de la sandbox). Les demandes ouvertes (permission, question) sont épinglées entre le fil et le compositeur, avec leurs boutons ; une fois tranchées, elles restent dans le fil avec leur issue (les permissions, dans le travail replié).
- Travail replié : une ligne par étape, qui ne montre jamais de ligne de commande. En cours, la dernière remarque de l'agent ; ensuite, le compte (« 2 commands, 1 search »), les échecs restant visibles, avec un trait par outil. Une remarque courte (une ligne, 240 caractères au plus) juste avant un outil y est rangée ; tout autre texte reste dans le fil. Dessous, une ligne par fichier modifié (`+n −n`), diff au clic.
- Commandes : « / » en début de message ouvre la liste de l'agent au-dessus du compositeur, sans prendre le focus (flèches, Tab ou Entrée pour compléter, Échap pour fermer ; un nom tapé en entier s'envoie avec Entrée). Les arguments attendus s'affichent ensuite. La liste vient de l'agent, jamais de sandy : commandes et skills de Claude, skills de Codex (insérés en `$nom`, le protocole n'ayant pas de commandes « / »).
- Copier : blocs de code, commandes (entières, pas leur résumé), sorties et réponse finale ont un bouton toujours visible ; un clic sur du code en ligne le copie, une bulle le dit au survol puis confirme. Un lien web s'ouvre dans le navigateur ; tout autre lien est inerte.
- Barre d'état (`StatusBar`), toujours au-dessus du compositeur : qui a la main (« Working… », « Your answer is needed », « Done. Your turn »), puis une ligne par tâche en fond, qui survit à la fin du tour. La fin d'une tâche reste dans le fil. D'un sous-agent, le fil ne garde que les fichiers modifiés.
- Domaine bloqué dans la vue formatée : une carte parmi les demandes épinglées, pas de bannière, mêmes actions et cases. Le message de relance part comme un message de l'utilisateur.
- Lancement formaté : tant que la sandbox se prépare, un panneau remplace le formulaire « New sandbox » (sortie de `sbx` en direct, temps écoulé, « Cancel ») ; en cas d'échec il garde la sortie et l'erreur.
- Bannière de domaine bloqué : sous l'en-tête du terminal, non modale, bordure `--attention`, une ligne par hôte bloqué. « Keep blocked » est l'action mise en avant, avec la case « Don't warn me again for this sandbox » (silence la bannière pour cet hôte exact dans cette sandbox, sans rien autoriser) ; « Allow … permanently » crée une règle limitée à la sandbox (hôte exact, port compris), jamais globale. La case « Once allowed, tell the agent to retry » (cochée par défaut) fait écrire à sandy un message `[sandy] …` dans la session après l'autorisation, retenu tant que l'agent demande une permission. Elle ne prend pas le focus : l'utilisateur peut être en train de taper à l'agent.

## Layout

- Sidebar étroite : « New sandbox » (toujours une sandbox neuve), puis les projets (point d'état = session la plus urgente) avec leurs sessions ouvertes dessous. Pas de sandboxes ni de barre d'onglets.
- Page projet (clic sur un projet) : sessions en cours, sandboxes du projet (« New session » = ré-attacher la sandbox, arrêter, supprimer), « New sandbox » pré-remplie. Les sandboxes sans workspace sont dans « Others ».
- Le terminal occupe la zone principale ; son filet est la frontière de sandbox (`--isolated` en cours, `--line` terminée).
- Actions (fermer, arrêter, supprimer) visibles au survol ou au focus clavier seulement. Pas de cartes ni de dégradés.
- Styles en classes dans `app.css`, pas d'inline. Vocabulaire de l'utilisateur, pas celui de `sbx`.
- Le workspace (Mounted ou Cloned) se choisit dans « New sandbox », avec l'explication du mode choisi, et ne change plus. Une sandbox clonée porte « cloned » à côté de son agent sur la page projet, et sa suppression prévient que le travail ni poussé ni récupéré, modifications non commitées comprises, sera perdu.
- Les kits se choisissent dans « New sandbox », une case par kit de l'agent, toutes cochées par défaut ; aucun choix affiché pour un agent sans kit. Un kit nécessaire à un autre reste coché et verrouillé, et dit lequel en a besoin. Changer d'agent garde ce qui est décoché ; après l'échec d'un lancement formaté, le formulaire revient avec les mêmes choix.
- La vue (Terminal ou Formatted) se choisit au lancement et ne change plus ; Formatted n'est proposé que pour les agents qui ont un protocole (Claude, Codex).
- Réglages : lien « Settings » en bas de la sidebar, page dans la zone principale (notifications desktop, vue par défaut, workspace par défaut des nouvelles sandboxes, mises à jour, domaines ignorés par sandbox avec « Warn again »).
- Guide AIDD : lien « Guide » au-dessus de « Settings », qui ouvre un panneau à droite de la vue en cours, sans la remplacer. On part d'une situation (« What do you want to do? ») vers ses étapes ordonnées ; chaque commande se copie, et s'insère dans la saisie de la session Claude ou Codex affichée, jamais envoyée : avant le brouillon en vue formatée (où elle remplace une commande AIDD laissée seule), au curseur dans un terminal. « Insert » est désactivé tant qu'un terminal attend une permission, et absent si la session liste ses commandes sans celle-là (kit AIDD manquant).
- Mise à jour : une ligne au-dessus de « Guide », présente seulement quand une nouvelle version est connue. Un clic télécharge (progression sur la ligne), le suivant redémarre ; après un échec, il ouvre Settings, qui donne la raison, « Try again » et le lien de téléchargement. Jamais de modale, sauf la confirmation d'arrêt des sessions.
- À venir : palette `⌘K`.
