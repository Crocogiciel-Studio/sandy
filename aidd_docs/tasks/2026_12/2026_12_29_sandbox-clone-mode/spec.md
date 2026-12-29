---
status: draft
---

# Mode clone à la création d'une sandbox

## Target

L'utilisateur choisit, à la création d'une sandbox, si l'agent travaille directement dans le dossier du projet ou sur un clone Git privé.

## Hard constraints

- Le choix se fait dans le formulaire « New sandbox », prérempli par une valeur par défaut réglable dans Settings ; sans réglage, le dossier est monté, comme aujourd'hui.
- Le choix vaut pour les vues terminal et formatée, et pour tous les agents.
- Le mode est fixé à la création : rouvrir une sandbox garde le sien, quel que soit le réglage.
- `sbx` reste la source de vérité : sandy ne mémorise pas le mode d'une sandbox, et reconnaît aussi celles créées hors de sandy.
- Un clone refusé par `sbx` (dossier hors dépôt Git, worktree) montre son erreur ; jamais de repli silencieux sur le montage.
- Une sandbox clonée se reconnaît sur la page projet, et sa suppression prévient que le travail ni poussé ni récupéré, modifications non commitées comprises, sera perdu.
- Un fichier du projet glissé dans une session clonée arrive à l'agent par un chemin qui existe dans la sandbox.
- Interface en anglais, tokens du thème uniquement.

## Non-goals

- Changer le mode d'une sandbox existante.
- Récupérer ou fusionner les commits d'un clone depuis sandy.
- Un réglage par projet.
- Reporter dans le clone les modifications non commitées de l'hôte.

## Done-when

- Avec « Cloned », la sandbox créée travaille sur un clone et le dossier de l'hôte n'est pas modifié par l'agent.
- Avec « Mounted », la sandbox se crée exactement comme aujourd'hui.
- Le défaut choisi dans Settings préremplit le formulaire et survit au redémarrage ; une valeur illisible redonne « Mounted ».
- « Cloned » sur un dossier hors dépôt Git affiche l'erreur de `sbx` et ne crée pas de sandbox montée.
- Supprimer une sandbox clonée affiche l'avertissement ; supprimer une sandbox montée garde le message actuel.
- Dans une session clonée, glisser un fichier présent dans le clone donne son chemin ; glisser un fichier absent du clone (ignoré par Git, non commité) donne celui d'une copie.

## Context

- Issue GitHub #116, dépendante de `aidd_docs/tasks/2026_12/2026_12_23_formatted-session-view/`.
