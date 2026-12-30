---
status: draft
---

# Guide AIDD à côté de la session

## Target

Un débutant en AIDD et en IA générative part de ce qu'il veut faire et trouve quelle commande lancer, dans quel ordre et pourquoi, sans quitter sa session.

## Hard constraints

- Le guide s'ouvre et se ferme depuis la sidebar, et s'affiche à côté de la vue en cours sans la remplacer ni interrompre une session.
- Il part d'une liste de situations : nouveau projet, projet existant, nouvelle feature, idée floue, bug, code à améliorer, travail à relire et livrer, « je suis perdu ».
- Chaque situation donne des étapes ordonnées : ce que fait l'étape, pourquoi, et sa commande avec un exemple de demande quand elle en attend une.
- Une nouvelle feature mène d'abord au SDLC complet, puis au même parcours pas à pas ; un nouveau projet mène au cadrage de l'idée puis à l'architecture ; « je suis perdu » mène au skill d'onboarding d'AIDD, que le guide ne refait pas.
- Le guide rappelle les quelques réflexes utiles à un débutant : donner le but et le critère de fin, une demande par session, relire avant de livrer.
- Toute commande se copie. Avec une session Claude ou Codex ouverte et active, elle s'insère aussi dans la saisie, sans jamais être envoyée ni effacer ce qui y est déjà. En vue formatée, elle remplace une commande AIDD laissée seule, sans demande derrière.
- L'insertion est indisponible quand sandy sait que l'agent attend une réponse à une demande dans le terminal, ou quand la session est terminée. Un terminal dont l'agent ne signale pas son état (Codex) garde l'insertion, comme le glisser-déposer.
- Les commandes sont écrites dans la syntaxe de l'agent de la session ; sans session, celle de Claude.
- Quand la liste de commandes de la session est connue, non vide, et ne contient pas une commande du guide, le guide le signale au lieu de proposer de l'insérer.
- Toutes les commandes citées existent dans le framework AIDD.
- Interface en anglais, tokens du thème uniquement, utilisable au clavier.

## Non-goals

- Lancer une commande à la place de l'utilisateur.
- Lire l'état du projet pour choisir l'étape suivante : l'onboarding d'AIDD le fait.
- Lister tous les skills AIDD.
- Télécharger ou mettre à jour le contenu du guide hors des versions de sandy.
- Les agents autres que Claude et Codex.

## Done-when

- Depuis une session en cours, ouvrir le guide laisse la session visible et utilisable.
- Choisir « Build a feature » montre la commande du SDLC en premier, puis les étapes séparées dans l'ordre.
- Copier une commande met son texte exact dans le presse-papiers.
- Insérer une commande la place dans la saisie de la session, en vue terminal et en vue formatée, sans l'envoyer ; un brouillon présent en vue formatée est conservé.
- Dans une session Codex, les commandes ont la syntaxe de Codex.
- Dans une session formatée qui liste ses commandes et n'a pas AIDD, le guide dit que la commande n'est pas disponible.
- Sans session ouverte, le guide se lit et ses commandes se copient.
- Fermer puis rouvrir le guide pendant le même lancement de sandy retrouve la situation choisie.

## Context

- Issue GitHub #125.
- Kit AIDD : #121.
