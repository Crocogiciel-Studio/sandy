# sandy

[![CI](https://github.com/Crocogiciel-Studio/sandy/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Crocogiciel-Studio/sandy/actions/workflows/ci.yml)
[![Release](https://github.com/Crocogiciel-Studio/sandy/actions/workflows/release.yml/badge.svg)](https://github.com/Crocogiciel-Studio/sandy/actions/workflows/release.yml)
[![Latest release](https://img.shields.io/github/v/release/Crocogiciel-Studio/sandy?include_prereleases)](https://github.com/Crocogiciel-Studio/sandy/releases)

Desktop app to run AI coding agents (Claude Code, Codex, Gemini…) in [Docker Sandboxes](https://docs.docker.com/ai/sandboxes/) (`sbx`), with a real GUI.

## Download

Installers for macOS, Windows and Linux are on the [Releases page](https://github.com/Crocogiciel-Studio/sandy/releases). sandy needs `sbx` and a Docker sign-in (`sbx login`).

The builds are not signed with a paid certificate yet, so your OS warns on first launch:

- **macOS**: open the `.dmg`, drag Sandy to Applications, then right-click it and choose **Open**. If macOS says the app is damaged, run `xattr -dr com.apple.quarantine /Applications/Sandy.app`.
- **Windows**: in the SmartScreen dialog, click **More info**, then **Run anyway**.
- **Linux**: `chmod +x sandy-*.AppImage && ./sandy-*.AppImage`, or install the `.deb`. An update renames the AppImage after its new version; name it `sandy.AppImage` to keep a shortcut working.

Sandy then updates itself: it tells you above **Settings** when a new version is out, and installs it when you click. Versions up to 1.4.0 cannot do that, so replace them by hand once.

On macOS, Sandy must be in a folder you can change, such as Applications.

## Develop

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Release

Push a version tag; the `Release` workflow builds the installers and publishes them, with the metadata installed copies read to update themselves.

```sh
git tag v0.1.0 && git push origin v0.1.0
```

To try an update on a Mac without publishing anything, run `scripts/try-update-mac.sh`.
