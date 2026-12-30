# syntax=docker/dockerfile:1
# Overlay recipe for the playwright mixin: the Playwright package, its
# Chromium build and the library list, under /opt and /etc/profile.d (never the agent's home, which
# may be a mounted volume).
FROM node:24-trixie-slim AS node

# The image `sbx run claude` starts from (sbx >= 0.51); the Codex one shares its Debian base.
# It has no node: the sandbox gets it from the node kit.
FROM docker.io/sbx/claude:latest AS build
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
ARG PLAYWRIGHT_VERSION
USER root
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright

# Chromium's system libraries: one list, shared with the install hook in playwright.yaml.
# Not `playwright install-deps`: it would need Playwright and node in the install hook, and pulls fonts and Xvfb.
COPY system-libs.txt /opt/playwright/system-libs.txt
RUN set -eux; \
    apt-get update; \
    DEBIAN_FRONTEND=noninteractive xargs -a /opt/playwright/system-libs.txt apt-get install -y --no-install-recommends; \
    rm -rf /var/lib/apt/lists/*

# Built in place, at the paths the sandbox will use, then copied out below.
RUN set -eux; \
    node /usr/local/lib/node_modules/npm/bin/npm-cli.js install -g --prefix /usr/local pnpm@10; \
    mkdir -p /opt/playwright /out/usr/local/bin /out/etc/profile.d; \
    cd /opt/playwright; \
    pnpm init >/dev/null; \
    pnpm add "playwright@${PLAYWRIGHT_VERSION}"; \
    ./node_modules/.bin/playwright install chromium; \
    # World-writable: a project that pins another release downloads its browser here at runtime.
    chmod -R a+rwX /opt/ms-playwright; \
    # Not a symlink: pnpm's launcher finds its package relative to the path it is called by.
    printf '#!/bin/sh\nexec /opt/playwright/node_modules/.bin/playwright "$@"\n' > /out/usr/local/bin/playwright; \
    chmod 0755 /out/usr/local/bin/playwright; \
    printf 'export PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright\nexport NODE_PATH=/opt/playwright/node_modules${NODE_PATH:+:$NODE_PATH}\n' > /out/etc/profile.d/playwright-env.sh

# Fails the build, not a user's session, if Chromium cannot launch with that list
# of libraries: the build base is an image the kit lands on.
RUN cd /opt/playwright && node -e "\
const { chromium } = require('playwright');\
(async () => {\
  const browser = await chromium.launch({ args: ['--no-sandbox'] });\
  const page = await browser.newPage();\
  await page.setContent('<h1>ok</h1>');\
  if ((await page.textContent('h1')) !== 'ok') process.exit(1);\
  await browser.close();\
})().catch((error) => { console.error(error); process.exit(1); });"

FROM scratch
COPY --from=build /opt/playwright /opt/playwright
COPY --from=build /opt/ms-playwright /opt/ms-playwright
COPY --from=build /out /
