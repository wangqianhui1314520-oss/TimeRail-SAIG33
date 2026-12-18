@echo off
cd /d "%~dp0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0mail_windows.ps1" -Launch
if errorlevel 1 pause
