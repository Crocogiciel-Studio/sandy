#!/bin/sh
# Tries the whole macOS update without publishing anything: packages two versions, installs the first in
# dist/try-update/apps, and serves the second from this Mac.
# Usage: scripts/try-update-mac.sh [--tampered | --broken]
#   --tampered  the served zip was altered: the update must be refused
#   --broken    the new version quits at launch: the first one must come back
set -eu

case "${1:-}" in
  '' | --tampered | --broken) ;;
  *) sed -n '2,6s/^# //p' "$0"; exit 2 ;;
esac
[ "$(uname)" = Darwin ] || { echo 'This only runs on macOS.' >&2; exit 1; }

# The app under test shares Sandy's data folder: updating it would end the real sessions.
if pgrep -f 'Sandy\.app/Contents/|pty-host\.js' >/dev/null; then
  echo 'Sandy or its sessions are running. Quit Sandy with "Stop sessions", then try again.' >&2
  exit 1
fi

cd "$(dirname "$0")/.."
port=8765
out=dist/try-update
rm -rf "$out"
mkdir -p "$out/apps"

# Same config, except where the app looks for updates: that is fixed in the package, never read at runtime.
sed '/^publish:/,/^  repo:/d' electron-builder.yml > "$out/config.yml"
printf 'publish:\n  provider: generic\n  url: http://localhost:%s\n' "$port" >> "$out/config.yml"

package() {
  # zip, even for the version opened from its folder: without it the update address is not written in the app.
  pnpm exec electron-builder --mac zip --config "$out/config.yml" --publish never \
    -c.extraMetadata.version="$1" -c.directories.output="$out/$1"
}

pnpm build
package 0.0.1
mv "$out"/0.0.1/mac*/Sandy.app "$out/apps/Sandy.app"

# `out` is the build, not the source: building again makes it whole.
if [ "${1:-}" = --broken ]; then
  trap 'pnpm build' EXIT
  echo 'process.exit(1);' > out/main/main.js
fi
package 0.0.2
if [ "${1:-}" = --broken ]; then
  pnpm build
  trap - EXIT
fi
if [ "${1:-}" = --tampered ]; then
  for zip in "$out"/0.0.2/*.zip; do printf x >> "$zip"; done
fi

cat <<TEXT

Sandy 0.0.1 opens from $out/apps. To try the update:
  1. Wait for "Update to 0.0.2" above Settings, or use "Check for updates" in Settings.
  2. Click it to download, then again to restart. Start a session first to see the confirmation.
  3. Check the result:
$(case "${1:-}" in
  --tampered) echo '     the update is refused, with a link to the download page, and Sandy still works.' ;;
  --broken) echo '     after about 2 minutes Sandy 0.0.1 comes back and says that the update failed.' ;;
  *) echo '     Sandy reopens, and Settings shows 0.0.2.' ;;
esac)
What happened is in ~/Library/Application Support/Sandy/update.log.
Press Ctrl+C here when done.

TEXT

open "$out/apps/Sandy.app"
node -e '
  const { createReadStream } = require("node:fs");
  const { basename, join } = require("node:path");
  const [folder, port] = process.argv.slice(1);
  require("node:http")
    .createServer((request, response) => {
      const file = createReadStream(join(folder, basename(new URL(request.url, "http://localhost").pathname)));
      file.on("error", () => response.writeHead(404).end());
      file.pipe(response);
    })
    .listen(Number(port), "localhost");
' "$out/0.0.2" "$port"
