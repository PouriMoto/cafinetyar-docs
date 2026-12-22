@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Cafinetyar Dashboard
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js نصب نیست. از https://nodejs.org نسخه LTS را نصب کنید و دوباره این فایل را اجرا کنید.
  pause
  exit /b 1
)
if not exist node_modules (
  echo اولین اجرا: در حال نصب بسته‌ها. چند دقیقه صبر کنید...
  call npm install
)
node dashboard\core\setup.mjs --quiet
node dashboard\core\server.mjs
echo.
echo داشبورد بسته شد.
pause
