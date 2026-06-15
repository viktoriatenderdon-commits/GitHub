#!/usr/bin/env bash
set -euo pipefail

# Деплой конструктора документов на Vibecode Black Hole
# Требуется: VIBE_API_KEY, VIBE_SESSION (Bearer token после OAuth)

API_KEY="${VIBE_API_KEY:?Set VIBE_API_KEY}"
SESSION="${VIBE_SESSION:-}"
APP_ID="${VIBE_APP_ID:-814fe3fa-f8eb-415f-a790-4d3a83f5bdf5}"
BASE="https://vibecode.bitrix24.tech/v1"

auth_headers=(-H "X-Api-Key: $API_KEY")
if [[ -n "$SESSION" ]]; then
  auth_headers+=(-H "Authorization: Bearer $SESSION")
fi

echo "==> Uploading sources..."
tar --exclude='./node_modules' --exclude='./.git' --exclude='./data' -czf /tmp/app-deploy.tar.gz -C "$(dirname "$0")/.." .
VERSION=$(curl -s -X POST "${auth_headers[@]}" \
  -H "Content-Type: application/gzip" \
  -H "X-Filename: deploy.tar.gz" \
  -H "X-Tags: manual,published" \
  --data-binary @/tmp/app-deploy.tar.gz \
  "$BASE/apps/$APP_ID/sources" | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['versionId'])")
echo "Source version: $VERSION"

if [[ -z "$SESSION" ]]; then
  echo ""
  echo "Для создания сервера нужен OAuth-токен сессии."
  echo "Откройте в браузере (авторизуйтесь в Битрикс24):"
  STATE="deploy$(date +%s)"
  echo "$BASE/oauth/authorize?app_key=$API_KEY&state=$STATE&redirect_uri=https://vibecode.bitrix24.tech/oauth/complete"
  echo ""
  echo "После авторизации получите токен и запустите:"
  echo "VIBE_SESSION=<token> $0"
  exit 0
fi

echo "==> Creating server..."
SERVER_ID=$(curl -s -X POST "${auth_headers[@]}" -H "Content-Type: application/json" \
  "$BASE/infra/servers" \
  -d '{
    "provider": "bitrix-cloud",
    "name": "b24-doc-constructor",
    "plan": "bc-micro",
    "region": "ru-central1-b",
    "image": "fd8d509adap8j23buglo"
  }' | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['id'])")
echo "Server: $SERVER_ID"

echo "==> Waiting for server..."
for i in $(seq 1 30); do
  STATUS=$(curl -s "${auth_headers[@]}" "$BASE/infra/servers/$SERVER_ID" | python3 -c "
import sys,json
d=json.load(sys.stdin)['data']
print(d['status'], d.get('blackholeStatus',''))
")
  echo "  $STATUS"
  if echo "$STATUS" | grep -q "running CONNECTED"; then break; fi
  sleep 10
done

echo "==> Deploying..."
DEPLOY=$(curl -s -X POST "${auth_headers[@]}" -H "Content-Type: application/json" \
  "$BASE/infra/servers/$SERVER_ID/deploy?stream=false" \
  -d "{
    \"source\": { \"versionId\": \"$VERSION\" },
    \"runtime\": \"node20\",
    \"install\": \"cd /opt/app && npm install --production\",
    \"start\": \"cd /opt/app && VIBE_API_KEY=$API_KEY node server.js\",
    \"port\": 3000,
    \"env\": { \"VIBE_API_KEY\": \"$API_KEY\", \"NODE_ENV\": \"production\" }
  }")
APP_URL=$(echo "$DEPLOY" | python3 -c "import sys,json; print(json.load(sys.stdin)['data'].get('appUrl',''))")
echo "App URL: $APP_URL"

echo "==> Setting access policy AUTHENTICATED (all portal users)..."
curl -s -X PATCH "${auth_headers[@]}" -H "Content-Type: application/json" \
  "$BASE/infra/servers/$SERVER_ID/access-policy" \
  -d '{"accessPolicy":"AUTHENTICATED"}' > /dev/null

echo "==> Updating app URL..."
curl -s -X PATCH "${auth_headers[@]}" -H "Content-Type: application/json" \
  "$BASE/apps/$APP_ID" -d "{\"appUrl\":\"$APP_URL\"}" > /dev/null

echo "==> Binding placements..."
for placement in LEFT_MENU CRM_DEAL_DETAIL_TAB CRM_CONTACT_DETAIL_TAB CRM_COMPANY_DETAIL_TAB CRM_DEAL_DETAIL_TOOLBAR; do
  TITLE="Конструктор документов"
  [[ "$placement" == "LEFT_MENU" ]] && TITLE="Документы"
  curl -s -X POST "${auth_headers[@]}" -H "Content-Type: application/json" \
    "$BASE/placements/bind" \
    -d "{\"placement\":\"$placement\",\"handler\":\"https://vibecode.bitrix24.tech/v1/bitrix-handler\",\"title\":\"$TITLE\"}" || true
done

echo "==> Publishing app..."
curl -s -X POST "${auth_headers[@]}" "$BASE/apps/$APP_ID/publish" | python3 -m json.tool

echo "Done! App: $APP_URL"
