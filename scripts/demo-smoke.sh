#!/usr/bin/env bash
# Smoke test for the demo stack in compose.yaml: starts it from nothing, checks
# that the explorer serves the app with its security headers, that its proxy
# reads seeded data and refuses writes, and that EHRbase isn't published.
# Removes the stack and its data afterwards unless KEEP=1.
#
#   scripts/demo-smoke.sh
#   COMPOSE_FILE=compose.yaml:other.yaml scripts/demo-smoke.sh   # extra overrides
#
# Needs: docker compose, curl, jq.
set -euo pipefail
cd "$(dirname "$0")/.."

BASE=${BASE:-http://127.0.0.1:8090}
API=$BASE/ehrbase/rest/openehr/v1

fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok    $*"; }

cleanup() {
  local rc=$?
  if ((rc != 0)); then docker compose logs --tail 50 >&2 || true; fi
  [[ ${KEEP:-} == 1 ]] || docker compose down -v --remove-orphans >/dev/null 2>&1 || true
  exit "$rc"
}
trap cleanup EXIT

docker compose down -v --remove-orphans >/dev/null 2>&1
docker compose up -d --build --wait --wait-timeout 600

# The app and its headers.
headers=$(curl -fsS -D - -o /dev/null "$BASE/")
grep -qi "^content-security-policy: default-src 'none'" <<<"$headers" || fail "no CSP on /"
grep -qi '^x-content-type-options: nosniff' <<<"$headers" || fail "no nosniff on /"
body=$(curl -fsS "$BASE/")
grep -q '<div id="root">' <<<"$body" || fail "/ isn't the app"
ok "app served with CSP"

# Seeded data through the read-only proxy.
patients=$(curl -fsS -X POST "$API/query/aql" -H 'Content-Type: application/json' \
  --data '{"q":"SELECT count(e/ehr_id/value) FROM EHR e"}' | jq '.rows[0][0]')
((patients >= 20)) || fail "expected >= 20 EHRs, got $patients"
ok "AQL through the proxy: $patients EHRs"
templates=$(curl -fsS "$API/definition/template/adl1.4" -H 'Accept: application/json' | jq length)
((templates >= 3)) || fail "expected >= 3 templates, got $templates"
ok "templates: $templates"

# Writes and the rest of EHRbase are refused.
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/ehr" -H 'Content-Type: application/json' --data '{}')
[[ $code == 405 ]] || fail "POST /ehr gave $code, expected 405"
code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/ehrbase/management/health")
[[ $code == 404 ]] || fail "management API gave $code, expected 404"
ok "writes 405, management 404"

# Only the explorer is published.
for svc in ehrbase postgres; do
  id=$(docker compose ps -q "$svc")
  [[ -n $id ]] || fail "no running $svc container"
  ports=$(docker inspect -f '{{json .NetworkSettings.Ports}}' "$id" | jq -r '.[]? // empty | .[]?.HostPort')
  [[ -z $ports ]] || fail "$svc publishes a port: $ports"
done
ok "only the explorer is published"

echo "demo smoke test passed"
