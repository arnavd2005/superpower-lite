#!/bin/bash
set -e

APP_DIR="/opt/superpower/SuperPower"

echo "=== Pulling latest code ==="
cd "$APP_DIR"
git pull

echo ""
echo "=== Restarting backend ==="
cd "$APP_DIR/backend"
source venv/bin/activate
pip install -r requirements.txt -q
pm2 restart backend

echo ""
echo "=== Building and restarting frontend ==="
cd "$APP_DIR/frontend"
npm install --silent
rm -rf .next
npm run build
pm2 restart frontend

echo ""
echo "=== Deploy complete ==="
pm2 status
