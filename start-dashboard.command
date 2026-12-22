#!/bin/bash
# مک/لینوکس: دوبار کلیک (یا در ترمینال: ./start-dashboard.command)
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js نصب نیست. از https://nodejs.org نسخه LTS را نصب کنید."; read -p "Enter..."; exit 1; }
[ -d node_modules ] || { echo "اولین اجرا: نصب بسته‌ها..."; npm install; }
node dashboard/core/setup.mjs --quiet
node dashboard/core/server.mjs
