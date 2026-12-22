@echo off
REM Turns off two-step login for a staff login whose phone was lost or replaced.
REM They can then log in with just their password and turn it on again in Accounts.
cd /d "%~dp0"
set /p NAME=Username to reset two-step login for: 
node server.js reset-two-step %NAME%
pause
