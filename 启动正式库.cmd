@echo off
setlocal
cd /d "%~dp0"
set "NODE=node"
if exist "runtime\node.exe" set "NODE=%~dp0runtime\node.exe"
"%NODE%" --disable-warning=ExperimentalWarning server\main.ts --clean --open
if errorlevel 1 pause
