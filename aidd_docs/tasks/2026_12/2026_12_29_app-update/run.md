# Run: Mise à jour de sandy depuis l'app

## Run 1

- Head: `8b68529`
- Left: rien n'a tourné sur macOS ni Windows (échange dans `/Applications`, Gatekeeper, `setFeedURL` avec la signature ad hoc, `.dmg`, NSIS, `pkexec`) ; `App.tsx` et `.gitignore` n'ont pas eu besoin de changer

| Task | Validation | Result |
| ---- | ---------- | ------ |
| 1.1 | `update-app.test.ts` avec un faux adapter | tous les scénarios du tableau passent |
| 1.2 | `pnpm build` ; app Linux packagée lancée en headless contre une source locale | version 1.6.0 trouvée ; non packagée, l'adapter refuse avant de lire `autoUpdater` (relecture) |
| 1.3 | `update-app.test.ts`, `preferences.test.ts` | préférence désactivée : aucune recherche automatique, la manuelle marche |
| 1.4 | `update-text.test.ts` | pas de ligne sans nouvelle version, numéro affiché sinon ; rendu non regardé |
| 2.1 | App Linux packagée en headless, fichier intact puis altéré ; `mac-app-swap.test.ts` | `ready`, puis `failed` avec « The downloaded file is damaged. » ; mauvais bundle refusé |
| 2.2 | `mac-app-swap.test.ts`, script lancé avec `sh` et de faux `open` et `pkill` | tous les scénarios passent sur Linux |
| 2.3 | `update-app.test.ts`, `quit-guard.test.ts`, `host-server.test.ts` ; app Linux en headless | annuler garde les sessions, l'hôte s'arrête avant l'installation ; l'AppImage est remplacée et relancée, et remise en place si le remplacement échoue |
| 3.1 | `electron-builder --linux`, puis `--mac zip --arm64 --x64`, avec `--publish never` | `latest-linux-arm64.yml` avec AppImage, deb et sha512 ; un seul `latest-mac.yml` avec les deux zips |
| 3.2 | `try-update-mac.sh` sur Linux avec de faux `uname`, `open` et `pgrep` | deux versions packagées, la seconde servie, étapes affichées ; à lancer sur un vrai Mac |
| 3.3 | `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` | les quatre passent |
