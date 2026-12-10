@echo off
title BOTW Combat Compendium - Local Server
echo Starting local server for BOTW Combat Compendium at http://localhost:8080 ...
start "" "http://localhost:8080"
python -m http.server 8080
pause
