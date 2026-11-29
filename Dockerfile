# CleanMusic source helper - for Railway, Render, Fly.io, NAS or a Raspberry Pi.
#
# yt-dlp is NOT shipped by CleanMusic. Whoever builds this image installs it
# through their own package manager (Alpine here: apk add yt-dlp). That is the
# point: the operator provides the extractor, the app only talks to this HTTP
# service (see docs/CONTRACT-SOURCE-HELPER.md).
FROM node:22-alpine

RUN apk add --no-cache yt-dlp ffmpeg

WORKDIR /app
COPY extras/plugins/source-helper.js extras/plugins/source-helper.html ./

# Containers listen on 0.0.0.0; PORT comes from the platform (Railway sets it).
ENV CM_HOST=0.0.0.0
ENV HOME=/data

# Access control:
#   CM_PASSWORD=...        required password (token is NOT exposed in /helper.json)
#   CM_PUBLIC_URL=https://...  only for the printed invite link
CMD ["node", "source-helper.js"]
