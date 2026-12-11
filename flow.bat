@echo off
setlocal
title FlowPilot
pushd "%~dp0"
if errorlevel 1 goto location_failed

where node.exe >nul 2>&1
if errorlevel 1 goto node_missing
node -e "const [major, minor] = process.versions.node.split('.').map(Number); process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1)"
if errorlevel 1 goto node_missing
where npm.cmd >nul 2>&1
if errorlevel 1 goto npm_missing

if not exist "node_modules\typescript\bin\tsc" goto install
if not exist "node_modules\swagger-ui-dist\package.json" goto install
goto build

:install
echo Installing project dependencies...
call npm.cmd ci
if errorlevel 1 goto failed

:build
echo Building FlowPilot...
call npm.cmd run build
if errorlevel 1 goto failed

echo Starting FlowPilot...
node dist\cli\index.js service start
if errorlevel 1 goto failed

node --input-type=module -e "import { loadConfig } from './dist/core/config.js'; import { spawn } from 'node:child_process'; const url = 'http://127.0.0.1:' + loadConfig().port + '/ui'; console.log('Opening ' + url); const child = spawn('cmd.exe', ['/d', '/c', 'start', '', url], { windowsHide: true }); child.on('error', () => { process.exitCode = 1; }); child.on('exit', code => { process.exitCode = code ?? 1; });"
if errorlevel 1 goto failed
popd
exit /b 0

:node_missing
echo Node.js 22.12 or newer is required. Install Node.js, then double-click this file again.
goto failed

:npm_missing
echo npm.cmd was not found. Install Node.js with npm, then try again.
goto failed

:failed
echo.
echo FlowPilot could not complete startup. Check the messages above.
pause
popd
exit /b 1

:location_failed
echo Could not open the project folder.
pause
exit /b 1
