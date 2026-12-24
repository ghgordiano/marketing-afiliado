@echo off
chcp 65001 >nul
title Robo TOP Ofertas 2K
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo O Node.js nao esta instalado. Baixe em https://nodejs.org  (versao LTS) e rode este arquivo de novo.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Instalando o robo pela primeira vez, aguarde 1 a 2 minutos...
  call npm install --omit=dev --no-audit --no-fund
)
node robo.mjs
pause
