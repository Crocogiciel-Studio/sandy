# Deployment

## Pipeline

- GitHub Actions : lint, tests et build sur macOS, Windows et Linux, par architecture (x64, arm64, mac universel).
- Pas de serveur ni d'environnement hébergé : sandy est une app locale.

## Release

- Un tag `v*` lance `release.yml`. Les deux architectures Mac sont packagées dans un seul job : elles partagent `latest-mac.yml`, que deux jobs s'écraseraient. Contrepartie : les tests ne tournent plus sur un Mac Intel à la release.
- Une release n'est créée que si `latest.yml`, `latest-mac.yml`, `latest-linux.yml` et `latest-linux-arm64.yml` sont là : c'est ce que lisent les apps installées pour se mettre à jour. Chaque mise à jour se télécharge en entier : les téléchargements partiels de la bibliothèque ne s'annulent pas face à un serveur muet.
- `scripts/try-update-mac.sh` essaie le cycle complet sur un Mac sans rien publier (`--tampered` : zip altéré, `--broken` : nouvelle version qui ne démarre pas).

- `electron-builder` publie les installeurs sur GitHub Releases, et `electron-updater` les distribue (voir `desktop.md`).
- Pas de signature payante pour l'instant : signature ad hoc sur macOS, contournement Gatekeeper et SmartScreen documenté dans le README.
- Plus tard : SignPath (gratuit pour l'open source) pour Windows, puis Apple Developer pour supprimer l'avertissement de Gatekeeper.
