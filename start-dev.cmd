@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (echo Install Node.js 24 first & pause & exit /b 1)
if not exist node_modules call npm ci
if not exist node_modules exit /b 1
node --disable-warning=ExperimentalWarning src/start.js --dev --open
if errorlevel 1 (pause & exit /b 1)
