---
status: draft
---

# Kits par agent, choisis à la création d'une sandbox

## Target

L'utilisateur choisit, à la création d'une sandbox Claude ou Codex, les kits qu'elle embarque ; tous le sont par défaut.

## Hard constraints

- Une sandbox Codex dispose d'AIDD, de Node, de Playwright et des consignes réseau de sandy ; la barre d'état reste réservée à Claude.
- Une sandbox Claude garde les kits et les plugins AIDD d'aujourd'hui, `aidd-ui` compris.
- Le formulaire ne propose que les kits de l'agent choisi ; un agent sans kit n'affiche aucun choix.
- Un kit nécessaire à un autre kit retenu est toujours embarqué, et le formulaire le montre.
- Le choix vaut pour les vues terminal et formatée, et seulement à la création.
- Un kit inconnu ou destiné à un autre agent est refusé.
- Tous les kits sont au format v3 et livrés avec l'app.
- Interface en anglais, tokens du thème uniquement.

## Non-goals

- Changer les kits d'une sandbox existante, ou montrer ceux qu'elle a.
- Mémoriser le choix ou le régler dans Settings.
- Ajouter ses propres kits.
- Les agents autres que Claude et Codex.
- Faire évoluer la PR du kit dans le dépôt AIDD.

## Done-when

- Sans toucher au choix, une sandbox Claude ou Codex se crée avec tous les kits de son agent.
- Dans une sandbox Codex, `codex plugin list` montre les plugins AIDD activés.
- Décocher un kit crée une sandbox sans ce kit.
- Décocher Node alors qu'AIDD ou Playwright est coché n'est pas possible ; décocher les deux le permet.
- Tout décocher crée une sandbox sans aucun kit de sandy.
- Changer d'agent montre les kits de cet agent.
- Une demande qui nomme un kit inconnu échoue sans créer de sandbox.
- Après l'échec d'un lancement en vue formatée, le formulaire revient avec les mêmes kits cochés.

## Context

- Issue GitHub #121.
- Kits v3 : #110. Kit AIDD multi-agents en v2 : https://github.com/ai-driven-dev/framework/pull/1042
