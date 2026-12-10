#!/usr/bin/env bash
# snapdoc 部署脚本：REST 直推 Worker（不需要 wrangler）
#
# 用法：
#   export CF_TOKEN=<Cloudflare API token：Workers Scripts:Edit / KV / DNS / Workers Routes>
#   export ACC=<account id>
#   export ZONE_NAME=example.com
#   export HOST=snapdoc.example.com
#   export KVNS=<KV namespace id>    # 可选，不填则不限流
#   ./deploy.sh
set -euo pipefail
cd "$(dirname "$0")"

CF=${CF_TOKEN:-}
if [ -z "$CF" ] && [ -f /root/.secrets/cloudflare.ini ]; then
  CF=$(grep dns_cloudflare_api_token /root/.secrets/cloudflare.ini | cut -d= -f2 | tr -d ' ')
fi
ACC=${ACC:?set ACC to your Cloudflare account id}
ZONE_NAME=${ZONE_NAME:-example.com}
NAME=${NAME:-snapdoc}
HOST=${HOST:-$NAME.$ZONE_NAME}
KVNS=${KVNS:-}

API="https://api.cloudflare.com/client/v4/accounts/$ACC"

node --check worker.js

META=$(cat <<JSON
{"main_module":"worker.js","compatibility_date":"2026-12-01","bindings":[
 {"name":"MODEL","type":"plain_text","text":"gemini-3.8-flash"},
 {"name":"DAILY_LIMIT","type":"plain_text","text":"20"},
 {"name":"TURNSTILE_SITEKEY","type":"plain_text","text":"${TURNSTILE_SITEKEY:-}"},
 {"name":"GLOBAL_LIMIT","type":"plain_text","text":"200"}
 $( [ -n "$KVNS" ] && echo ",{\"name\":\"RATE\",\"type\":\"kv_namespace\",\"namespace_id\":\"$KVNS\"}" )
]}
JSON
)

curl -s -X PUT "$API/workers/scripts/$NAME" \
  -H "Authorization: Bearer $CF" \
  -F "metadata=$META;type=application/json" \
  -F "worker.js=@worker.js;type=application/javascript+module" \
  | python3 -c "import sys,json;d=json.load(sys.stdin);print('deploy:',d['success'],d.get('errors') or '')"

if [ -f /root/.hermes/.env ]; then
  KEY=$(grep -m1 '^GEMINI_API_KEY=' /root/.hermes/.env | cut -d= -f2- | tr -d '"' | tr -d "'")
  curl -s -X PUT "$API/workers/scripts/$NAME/secrets" -H "Authorization: Bearer $CF" \
    -H "content-type: application/json" \
    -d "{\"name\":\"GEMINI_API_KEY\",\"text\":\"$KEY\",\"type\":\"secret_text\"}" \
    | python3 -c "import sys,json;print('secret:',json.load(sys.stdin)['success'])"
fi

if [ -n "${TURNSTILE_SECRET:-}" ]; then
  curl -s -X PUT "$API/workers/scripts/$NAME/secrets" -H "Authorization: Bearer $CF" \
    -H "content-type: application/json" \
    -d "{\"name\":\"TURNSTILE_SECRET\",\"text\":\"$TURNSTILE_SECRET\",\"type\":\"secret_text\"}" \
    | python3 -c "import sys,json;print('turnstile secret:',json.load(sys.stdin)['success'])"
fi

ZID=$(curl -s -H "Authorization: Bearer $CF" "https://api.cloudflare.com/client/v4/zones?name=$ZONE_NAME" \
  | python3 -c "import sys,json;print(json.load(sys.stdin)['result'][0]['id'])")

# 路由（POST）
curl -s -X POST "https://api.cloudflare.com/client/v4/zones/$ZID/workers/routes" \
  -H "Authorization: Bearer $CF" -H "content-type: application/json" \
  -d "{\"pattern\":\"$HOST/*\",\"script\":\"$NAME\"}" \
  | python3 -c "import sys,json;d=json.load(sys.stdin);print('route:',d['success'],d.get('errors') or '')"

# 占位 DNS（AAAA 100:: 橙云）
EX=$(curl -s -H "Authorization: Bearer $CF" "https://api.cloudflare.com/client/v4/zones/$ZID/dns_records?name=$HOST" \
  | python3 -c "import sys,json;print(len(json.load(sys.stdin)['result']))")
if [ "$EX" = "0" ]; then
  curl -s -X POST "https://api.cloudflare.com/client/v4/zones/$ZID/dns_records" \
    -H "Authorization: Bearer $CF" -H "content-type: application/json" \
    -d "{\"type\":\"AAAA\",\"name\":\"$HOST\",\"content\":\"100::\",\"proxied\":true,\"ttl\":1}" \
    | python3 -c "import sys,json;print('dns:',json.load(sys.stdin)['success'])"
else
  echo "dns: exists"
fi

echo "--- health ---"
sleep 3
curl -s "https://$HOST/health"; echo
