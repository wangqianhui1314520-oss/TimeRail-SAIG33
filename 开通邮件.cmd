@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0mail_windows.ps1"
set "RESULT=%ERRORLEVEL%"
pause
exit /b %RESULT%
