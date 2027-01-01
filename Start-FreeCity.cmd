@echo off
setlocal
cd /d "%~dp0"
title Free City - Road Studio 0.11
where node.exe >nul 2>&1
if errorlevel 1 (
 echo Node.js is required on the EDITOR PC only.
 echo Please install the LTS release from https://nodejs.org/ then reopen this file.
 pause
 exit /b 1
)
node -e "if(Number(process.versions.node.split('.')[0]) < 20) process.exit(1)"
if errorlevel 1 (
 echo Please install Node.js 20 or newer.
 pause
 exit /b 1
)
node city\server.cjs --open
if errorlevel 1 pause
endlocal
