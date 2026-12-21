@echo off
chcp 65001 >nul
cd /d "%~dp0..\.."
title Grand House CSV Sync
echo Grand House CSV Sync - close this window or press Ctrl+C to stop.
node tools\csv-sync\sync.mjs
pause
