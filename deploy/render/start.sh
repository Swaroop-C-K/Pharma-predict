#!/bin/bash
# Runs the worker in the background and the API in the foreground. If either stops, the container exits so Render restarts it.
/opt/venv/bin/python -m pgx_worker &
WORKER=$!
cd /app/apps/api
npx tsx src/main.ts &
API=$!
trap 'kill $WORKER $API 2>/dev/null' TERM INT
wait -n $WORKER $API
kill $WORKER $API 2>/dev/null
exit 1
