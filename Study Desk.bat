@echo off
rem Starts Study Desk on this computer and opens it in the browser. Keep this window open while you use it.
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (py -3 server\app.py %*) else (python server\app.py %*)
if errorlevel 1 pause
