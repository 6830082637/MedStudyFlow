@echo off
setlocal
cd /d "%~dp0"
echo Starting MedStudyFlow at http://localhost:8080
where py >nul 2>nul
if %errorlevel%==0 (
  start "MedStudyFlow Server" /min py -m http.server 8080
  timeout /t 2 >nul
  start "" http://localhost:8080
  goto :eof
)
where python >nul 2>nul
if %errorlevel%==0 (
  start "MedStudyFlow Server" /min python -m http.server 8080
  timeout /t 2 >nul
  start "" http://localhost:8080
  goto :eof
)
echo Python was not found. Install Python or run: npx serve .
pause
