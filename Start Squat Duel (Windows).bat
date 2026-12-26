@echo off
rem Double-click to play. Starts the game on this computer only and opens Chrome.
title Squat Duel
if not exist "%~dp0tools\serve.ps1" (
  echo Please unzip the whole folder first, then open this file again.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\serve.ps1"
if not %errorlevel%==0 pause
