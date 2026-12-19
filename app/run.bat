@echo off
rem Builds OAK Shield from this checkout and opens it (Windows).
rem   run.bat             build, then open the app window
rem   run.bat --browser   build, then open it in a browser instead
rem Any options are passed on to the app (python -m oakshield --help lists them).
rem It brings the Python and web dependencies up to date, builds the page into src\oakshield\web, then starts the app.
rem It runs no tests: the checks are in AGENTS.md. On Linux or macOS, use run.sh.
setlocal
cd /d "%~dp0"
rem Each check runs the tool itself; its output goes to NUL (Windows' null device).
uv --version >NUL 2>&1 || (echo uv is needed: https://docs.astral.sh/uv/ & pause & exit /b 1)
call npm --version >NUL 2>&1 || (echo Node.js ^(npm^) is needed: https://nodejs.org/ & pause & exit /b 1)

echo Python dependencies...
uv sync || goto failed

rem npm ci only when package-lock.json changed since the last install (a copy of it is kept in node_modules).
fc /b web\package-lock.json web\node_modules\.oakshield-lock.json >NUL 2>&1
if errorlevel 1 (
  echo Web dependencies...
  pushd web
  call npm ci || (popd & goto failed)
  copy /y package-lock.json node_modules\.oakshield-lock.json >NUL
  popd
)

echo Building the page...
pushd web
call npm run build || (popd & goto failed)
popd

echo Starting OAK Shield...
uv run python -X utf8 -m oakshield %*
exit /b %errorlevel%

:failed
echo.
echo The build stopped: see the messages above.
pause
exit /b 1
