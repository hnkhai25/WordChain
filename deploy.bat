@echo off
rem Copy the game to a Linux server, starting it if it is not running:  deploy.bat user@server
cd /d "%~dp0"
if "%~1"=="" (echo Usage: deploy.bat user@server & exit /b 1)
tar -cf - --exclude=custom-words.txt --exclude=__pycache__ server.py rooms.py server.sh web | ssh %1 "mkdir -p wordchain && tar -xf - -C wordchain && sh wordchain/server.sh start"
if errorlevel 1 (echo Deploy failed. & exit /b 1)
rem Words saved on the server are kept. Yours are only copied the first time.
ssh %1 "test -f wordchain/web/custom-words.txt || cat > wordchain/web/custom-words.txt" < web\custom-words.txt
