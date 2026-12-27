@echo off
setlocal
title Tegelkungen
cd /d "%~dp0"

if not exist "server.js" goto unpacked

rem --- 1. Spelet som eget program: Tegelkungen.exe i mappen .spel ---
set "EVER=45.8.2"
set "EARCH=x64"
set "EHASH=995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "EARCH=arm64"
if /i "%EARCH%"=="arm64" set "EHASH=5d12016a128e277d8f765daccd6102ceae349f526b6f77879fb7b75fe8a55e94"
set "SPEL=%~dp0.spel"
set "EXE=%SPEL%\Tegelkungen.exe"
rem tidigare hamtade program behalls, sa att inget laddas ner igen
if exist "%SPEL%\Skarpnack 3D.exe" set "EXE=%SPEL%\Skarpnack 3D.exe"
if exist "%SPEL%\klar-%EVER%.txt" if exist "%EXE%" goto start_exe

echo.
echo  Forsta starten: spelet hamtar sitt eget programfonster, ca 160 MB.
echo  Det hander bara en gang. Inget installeras i Windows.
echo.
if not exist "%SPEL%" mkdir "%SPEL%"
set "EURL=https://github.com/electron/electron/releases/download/v%EVER%/electron-v%EVER%-win32-%EARCH%.zip"
set "EZIP=%SPEL%\hamtning.zip"
if exist "%EZIP%" del "%EZIP%"
curl.exe -fL --retry 3 --progress-bar -o "%EZIP%" "%EURL%"
if errorlevel 1 powershell -NoProfile -Command "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol='Tls12'; Invoke-WebRequest -UseBasicParsing $env:EURL -OutFile $env:EZIP"
if not exist "%EZIP%" goto browser
echo  Kontrollerar filen...
certutil -hashfile "%EZIP%" SHA256 | findstr /i "%EHASH%" >nul
if errorlevel 1 goto badzip
echo  Packar upp...
tar.exe -xf "%EZIP%" -C "%SPEL%" 2>nul
if not exist "%SPEL%\electron.exe" powershell -NoProfile -Command "$ProgressPreference='SilentlyContinue'; Expand-Archive -Force -LiteralPath $env:EZIP -DestinationPath $env:SPEL"
if not exist "%SPEL%\electron.exe" goto badzip
if exist "%EXE%" del "%EXE%"
set "EXE=%SPEL%\Tegelkungen.exe"
if exist "%SPEL%\Tegelkungen.exe" del "%SPEL%\Tegelkungen.exe"
ren "%SPEL%\electron.exe" "Tegelkungen.exe"
del "%EZIP%"
if not exist "%SPEL%\resources\app" mkdir "%SPEL%\resources\app"
>"%SPEL%\resources\app\package.json" echo {"name":"skarpnack-3d","main":"index.js"}
>"%SPEL%\resources\app\index.js" echo require("../../../app/main.js");
>"%SPEL%\klar-%EVER%.txt" echo klar
echo  Klart! Nasta gang kan du aven starta med genvagen i spelmappen.

:start_exe
start "" "%EXE%"
exit /b 0

:badzip
if exist "%EZIP%" del "%EZIP%"
:browser
echo.
echo  Programfonstret kunde inte hamtas. Spelet startar i webblasaren i stallet.
echo.

rem --- 2. Reserv: webblasaren. Finns Node.js 18 eller nyare redan? ---
set "NODE=%~dp0.node\node.exe"
call :check
if not errorlevel 1 goto run
set "NODE=node"
call :check
if not errorlevel 1 goto run
set "NODE=%ProgramFiles%\nodejs\node.exe"
call :check
if not errorlevel 1 goto run

rem --- 3. Annars: officiell node.exe till mappen .node, inget installeras i Windows ---
set "VER=v24.22.2"
set "ARCH=x64"
set "HASH=1c331340fa6cac5e4294725959070a143fa0507195a78ad77eed7943f719aac9"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "ARCH=arm64"
if /i "%ARCH%"=="arm64" set "HASH=e2d6e75a0bfe4c176316d7c732eb8def9d94570c759eaeab335473a015abb7ea"
set "URL=https://nodejs.org/dist/%VER%/win-%ARCH%/node.exe"
set "NODE=%~dp0.node\node.exe"
set "TMPF=%~dp0.node\node.tmp"

echo.
echo  Node.js saknas. Det laddas nu ner till spelmappen, ca 100 MB.
echo  Bara en nedladdning, sedan startar spelet direkt.
echo.
if not exist "%~dp0.node" mkdir "%~dp0.node"
if exist "%TMPF%" del "%TMPF%"

curl.exe -fL --retry 3 --progress-bar -o "%TMPF%" "%URL%"
if errorlevel 1 powershell -NoProfile -Command "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol='Tls12'; Invoke-WebRequest -UseBasicParsing $env:URL -OutFile $env:TMPF"
if not exist "%TMPF%" goto failed

echo  Kontrollerar filen...
certutil -hashfile "%TMPF%" SHA256 | findstr /i "%HASH%" >nul
if errorlevel 1 goto badfile
move /y "%TMPF%" "%NODE%" >nul
call :check
if errorlevel 1 goto failed
echo  Klart!
echo.

:run
chcp 65001 >nul
"%NODE%" server.js --open
if errorlevel 1 pause
exit /b

:check
"%NODE%" -e "process.exit(parseInt(process.versions.node)>=18?0:1)" >nul 2>nul
exit /b %errorlevel%

:badfile
del "%TMPF%"
echo.
echo  Den nedladdade filen var skadad och har tagits bort. Starta filen igen.
echo.
pause
exit /b 1

:failed
if exist "%TMPF%" del "%TMPF%"
echo.
echo  Nedladdningen misslyckades. Kontrollera internet och starta filen igen.
echo.
pause
exit /b 1

:unpacked
echo.
echo  Resten av spelet saknas. Packa upp hela zip-filen och starta filen i den mappen.
echo.
pause
exit /b 1
