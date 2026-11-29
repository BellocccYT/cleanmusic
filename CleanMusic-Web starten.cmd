@echo off
title CleanMusic Web
cd /d "%~dp0"
echo.
echo   CleanMusic Web wird gebaut und gestartet ...
echo.
echo   Danach oeffnet sich der Browser. Dieses Fenster bitte offen lassen.
echo   Beenden mit Strg+C.
echo.

node --version >nul 2>&1
if errorlevel 1 (
  echo   FEHLER: Node.js ist nicht installiert.
  echo   Download: https://nodejs.org
  pause
  exit /b 1
)

node web\scripts\build.js
if errorlevel 1 (
  echo.
  echo   Bauen fehlgeschlagen.
  pause
  exit /b 1
)

echo.
node web\scripts\serve.js --lan --open
if errorlevel 1 (
  echo.
  echo   Start fehlgeschlagen - ist Port 4780 vielleicht schon belegt?
  pause
)
