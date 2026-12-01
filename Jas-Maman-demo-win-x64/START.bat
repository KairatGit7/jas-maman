@echo off
setlocal
pushd "%~dp0" || exit /b 1
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-mysql.ps1"
set "JM_RESULT=%ERRORLEVEL%"
popd
if not "%JM_RESULT%"=="0" (
  echo.
  echo Launch failed. See the message above. Instructions are in README.md.
  pause
)
exit /b %JM_RESULT%
