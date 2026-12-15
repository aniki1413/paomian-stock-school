#!/usr/bin/env bash
# 本機跑 v1.1 e2e：建置 → 啟動自己的預覽（只殺自己的 PID）→ 跑 e2e。
set -u
cd "$(dirname "$0")/.."
PORT=${PORT:-4317}
npm run build >/tmp/stock-e2e-build.log 2>&1 || { echo "build failed"; exit 1; }
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port "$PORT" --strictPort >/tmp/stock-e2e-preview.log 2>&1 &
PID=$!
for i in $(seq 1 40); do curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break; sleep 0.5; done
E2E_BASE="http://127.0.0.1:$PORT/" node --import ./scripts/ts-test-register.mjs e2e/v11.e2e.mjs
CODE=$?
kill "$PID" 2>/dev/null
exit $CODE
