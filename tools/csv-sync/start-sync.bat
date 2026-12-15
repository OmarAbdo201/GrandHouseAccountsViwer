@echo off
chcp 65001 >nul
cd /d "%~dp0..\.."
title PlayVault CSV Sync
echo PlayVault CSV Sync - close this window or press Ctrl+C to stop.
node tools\csv-sync\sync.mjs
pause
