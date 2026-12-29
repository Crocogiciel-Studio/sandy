---
status: draft
---

# Mise à jour de sandy depuis l'app

## Target

Un utilisateur de sandy passe à la dernière version depuis l'app, sur macOS, Windows ou Linux, sans retourner sur la page des releases.

## Hard constraints

- Aucun certificat payant : la mise à jour marche avec les builds non signés actuels.
- sandy cherche une nouvelle version au lancement, puis une fois par jour. Cette recherche automatique se désactive dans Settings.
- Une recherche automatique qui échoue (hors ligne, service indisponible) ne montre rien. Une recherche demandée par l'utilisateur dit toujours son résultat.
- Une nouvelle version est signalée par une ligne discrète près de « Settings », jamais par une modale.
- Settings montre la version actuelle et « Check for updates ».
- Rien n'est téléchargé ni installé sans une action de l'utilisateur.
- Si des sessions tournent, l'installation demande d'abord l'accord de les arrêter ; refuser les laisse intactes.
- Un téléchargement dont l'intégrité n'est pas vérifiée n'est jamais installé.
- Sur macOS, l'ancienne version n'est supprimée qu'une fois la nouvelle démarrée ; sinon elle est remise en place.
- Un lien vers la page de téléchargement est proposé chaque fois que la mise à jour automatique est impossible ou échoue.
- Une app lancée en développement ne se remplace jamais.
- Interface en anglais, tokens du thème uniquement (`design.md`).

## Non-goals

- Signature payante et notarisation.
- Canaux bêta et préversions.
- Revenir à une version antérieure à la demande.
- Garder les sessions vivantes pendant une mise à jour.
- Mettre à jour les versions déjà publiées (1.4.0 et avant) : elles n'ont pas cette fonction.

## Done-when

- Quand une version plus récente est publiée, l'app la signale près de « Settings » avec son numéro ; à jour, elle ne montre rien.
- Un clic télécharge la mise à jour en montrant sa progression, puis propose de redémarrer ; après redémarrage, Settings affiche la nouvelle version.
- Avec une session en cours, redémarrer demande confirmation ; annuler laisse la session tourner et la mise à jour prête.
- Un fichier altéré est refusé avec une erreur claire et le lien de téléchargement, et l'app en place reste utilisable.
- Sur macOS, si la nouvelle version ne démarre pas, l'ancienne est remise en place et se relance.
- Sur macOS, depuis un emplacement que l'utilisateur ne peut pas modifier, l'app propose le lien de téléchargement au lieu d'installer.
- Hors ligne, le lancement ne montre aucune erreur ; « Check for updates » dit que la recherche a échoué.
- Recherche automatique désactivée, aucune recherche ne part au lancement ; « Check for updates » marche encore.
- Une release publiée contient ce qu'il faut pour mettre à jour chaque OS et architecture livrés.

## Stakeholders

- Decider: l'auteur de sandy
- Owner: l'auteur de sandy
- Consumer: utilisateurs des builds publiés

## Context

- Issue : https://github.com/Crocogiciel-Studio/sandy/issues/115
- Sessions qui survivent à l'app : #78
