@echo off
title CleanMusic mit vollem Ton
cd /d "%~dp0"

echo.
echo   CleanMusic mit vollem Ton startet ...
echo   Web-App + Quellen-Helfer (braucht ein selbst installiertes yt-dlp)
echo.
echo   Fenster offen lassen. Beenden mit Strg+C.
echo.

node --version >nul 2>&1
if errorlevel 1 (
  echo   FEHLER: Node.js ist nicht installiert.  https://nodejs.org
  pause
  exit /b 1
)

yt-dlp --version >nul 2>&1
if errorlevel 1 (
  echo   Hinweis: yt-dlp wurde nicht gefunden.
  echo   Installieren mit:  winget install yt-dlp
  echo   Ohne yt-dlp zeigt die Web-App nur die 30-Sekunden-Vorschauen.
  echo.
)

if not exist "site\app\index.html" (
  echo   Web-App wird gebaut ...
  node web\scripts\build.js
  if errorlevel 1 (
    echo   Bauen fehlgeschlagen.
    pause
    exit /b 1
  )
)

echo.
node extras\plugins\source-helper.js --port 4791 --lan --open
if errorlevel 1 (
  echo.
  echo   Start fehlgeschlagen - ist Port 4791 schon belegt?
  pause
)
