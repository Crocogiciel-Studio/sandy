---
status: draft
---

# Vue de session formatée

## Target

Un dev qui découvre les agents mène une tâche de bout en bout avec Claude Code dans sandy, depuis une vue formatée, sans avoir besoin du terminal.

## Hard constraints

- La vue s'appuie sur la sortie structurée de l'agent, jamais sur l'analyse de l'écran du terminal.
- La vue se choisit à l'ouverture d'une session (terminal ou formatée), avec une valeur par défaut dans Settings ; elle ne change plus pendant la session.
- La vue terminal reste disponible et se comporte comme aujourd'hui.
- La vue affiche les réponses de l'agent en markdown rendu, chaque action de l'agent (outil appelé, fichier modifié, diff) et ce qu'il attend de l'utilisateur.
- Une question ou une demande de permission de l'agent se traite dans la vue, par des boutons ou un champ de réponse, sans clavier de terminal.
- Le mode de permission est celui de la sandbox, comme en vue terminal : sandy n'en impose aucun. Avec le mode par défaut de `sbx` (`bypassPermissions`), aucune demande de permission n'est émise.
- L'agent tourne dans sa sandbox comme une session terminal : mêmes isolation, policies réseau et secrets.
- Un domaine bloqué apparaît dans la vue formatée sans bannière au-dessus de la session, avec les mêmes actions : laisser bloqué (avec « ne plus prévenir »), autoriser pour cette sandbox, prévenir l'agent de réessayer.
- Une session formatée survit à sandy comme une session terminal : fermer la fenêtre ou quitter avec « Keep running » la laisse tourner, et son fil revient intact.
- Les notifications desktop et l'état de la session (en cours, en attente, attention, terminée) marchent comme pour une session terminal.
- La vue formatée n'est proposée que pour les agents qui la supportent ; pour les autres, l'ouverture se fait en terminal.
- Interface en anglais, tokens du thème uniquement (`design.md`).

## Non-goals

- Basculer d'une vue à l'autre au cours d'une session.
- Un chat généraliste (historique multi-conversations, édition de messages, pièces jointes riches).
- Les agents autres que Claude Code et Codex.
- Codex si son mode structuré ne permet pas une conversation interactive : il reste alors en vue terminal, avec la raison notée.

## Done-when

- Avec la vue formatée par défaut, une nouvelle session Claude Code s'ouvre sans terminal : l'utilisateur envoie une demande, lit la réponse mise en forme et voit chaque outil appelé et chaque diff.
- Dans une sandbox dont le mode de permission en émet, quand l'agent demande une permission, la session passe en attente, la demande s'affiche avec ses boutons, et refuser empêche l'action.
- Quand l'agent pose une question, l'utilisateur y répond depuis la vue et l'agent reprend.
- Un domaine bloqué pendant une session formatée s'affiche dans la vue ; « Allow » crée la règle limitée à la sandbox et l'agent est prévenu de réessayer ; « Keep blocked » ne crée aucune règle.
- Avec la vue terminal par défaut, ou pour un agent non supporté, la session s'ouvre en terminal comme aujourd'hui.
- Une session formatée reste ouverte quand on ferme puis rouvre la fenêtre, ou quand on quitte sandy avec « Keep running » puis qu'on le relance : son fil revient intact.
- Codex : soit une session formatée fonctionne comme ci-dessus, soit la vue formatée n'est pas proposée pour Codex et la raison est documentée.

## Stakeholders

- Decider: l'auteur de sandy
- Owner: l'auteur de sandy
- Consumer: devs qui découvrent les agents

## Context

- Epic : https://github.com/Crocogiciel-Studio/sandy/issues/108
- Bannière de domaine bloqué et relance de l'agent : #83, #106
