# Quellen-Helfer als Container – für Railway, Render, Fly.io, NAS oder Pi.
#
# yt-dlp wird hier NICHT mitgeliefert – wer das Image baut, holt es über den
# Paketmanager seiner Distribution (hier Alpine: apk add yt-dlp). Genau das ist
# der Punkt: die Software wird vom Betreiber installiert, nicht von CleanMusic
# ausgeliefert.
FROM node:22-alpine

RUN apk add --no-cache yt-dlp ffmpeg

WORKDIR /app
# Build-Kontext ist der Projektordner (Railway und Compose bauen von dort).
COPY extras/plugins/source-helper.js extras/plugins/source-helper.html ./

# Container hören auf 0.0.0.0; PORT kommt von der Plattform (Railway setzt sie).
ENV CM_HOST=0.0.0.0
ENV HOME=/data
VOLUME ["/data"]
EXPOSE 4791

# Passwort/Zugang über Umgebungsvariablen setzen:
#   CM_PASSWORD=…        erzwingt den Passwort-Modus (Token steht nicht in /helper.json)
#   CM_PUBLIC_URL=https://…  nur für die angezeigte Einladungsadresse
CMD ["node", "source-helper.js"]
