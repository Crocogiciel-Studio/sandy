# syntax=docker/dockerfile:1
FROM scratch
COPY --chmod=0755 statusline.sh /opt/claude-statusline/statusline.sh
