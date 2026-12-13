@echo off
rem Opens a JOA table on this computer and shares it through a free Cloudflare tunnel.
rem Messages are printed by Node (UTF-8); this file stays ASCII on purpose.
setlocal
cd /d "%~dp0"
set "JOA_NODE=node"
if exist "%~dp0.tools\node.exe" set "JOA_NODE=%~dp0.tools\node.exe"
if "%JOA_NODE%"=="node" (
    where node >nul 2>nul || (
        echo Node.js 24 or newer is required: https://nodejs.org
        pause
        exit /b 1
    )
)
title JOA table
"%JOA_NODE%" "%~dp0server\host.js" %*
if errorlevel 1 pause
endlocal
