# syntax=docker/dockerfile:1
# Overlay recipe for the node mixin. trixie: the Debian release of the sandbox image, so the same glibc.
ARG NODE_MAJOR=24
FROM node:${NODE_MAJOR}-trixie-slim AS build
ARG PNPM_MAJOR
# cp -a: npm, npx and pnpm are relative symlinks, which COPY would replace with their targets.
RUN set -eux; \
    npm install -g --no-fund --no-audit "pnpm@${PNPM_MAJOR}"; \
    mkdir -p /out/usr/local/bin /out/usr/local/lib; \
    cd /usr/local/bin; \
    cp -a node npm npx pnpm pnpx /out/usr/local/bin/; \
    cp -a /usr/local/lib/node_modules /out/usr/local/lib/

FROM scratch
COPY --from=build /out /
