@echo off
chcp 65001 >nul
title Robo TOP Ofertas 2K
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto semnode
if not exist node_modules echo Instalando o robo pela primeira vez, aguarde 1 a 2 minutos...
if not exist node_modules call npm install --omit=dev --no-audit --no-fund
node robo.mjs
echo.
echo O robo parou. Se apareceu algum erro acima, tire um print.
pause
exit /b 0

:semnode
echo O Node.js nao foi encontrado.
echo Se acabou de instalar, reinicie o computador e tente de novo.
echo Se nao instalou, baixe em https://nodejs.org (versao LTS).
pause
exit /b 1
