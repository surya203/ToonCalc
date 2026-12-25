#!/usr/bin/env bash
# ToonCalc MVP test runner.
# Usage: ./run_tests.sh [api|ui|all] [extra pytest args...]
# Env:   API_BASE_URL (default http://localhost:8001)
#        FRONTEND_URL (default http://localhost:5173)
#        BROWSER_CHANNEL (default chrome; set to "" to use Playwright's bundled Chromium)
# Exit codes: pytest's exit code; 2 = usage error; 3 = target server not reachable.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$HERE"

MODE="${1:-all}"
if [[ $# -gt 0 ]]; then shift; fi
case "$MODE" in
  api|ui|all) ;;
  -h|--help|help)
    sed -n '2,8p' "$0"; exit 0 ;;
  *) echo "Unknown mode '$MODE'. Use: api | ui | all"; exit 2 ;;
esac

export API_BASE_URL="${API_BASE_URL:-http://localhost:8001}"
export FRONTEND_URL="${FRONTEND_URL:-http://localhost:5173}"
mkdir -p artifacts

# Pick a Python that has pytest + playwright (local .venv preferred).
PY=""
for cand in "$HERE/.venv/bin/python" python3; do
  if command -v "$cand" >/dev/null 2>&1 && "$cand" -c "import pytest, playwright, requests" >/dev/null 2>&1; then
    PY="$cand"; break
  fi
done
if [[ -z "$PY" ]]; then
  echo "Test dependencies missing. Creating $HERE/.venv ..."
  if command -v uv >/dev/null 2>&1; then
    uv venv -q "$HERE/.venv" && uv pip install -q --python "$HERE/.venv/bin/python" -r requirements.txt
  else
    python3 -m venv "$HERE/.venv" && "$HERE/.venv/bin/python" -m pip install -q -r requirements.txt
  fi
  PY="$HERE/.venv/bin/python"
fi

reachable() {
  "$PY" - "$1" <<'EOF'
import sys, urllib.request
try:
    urllib.request.urlopen(sys.argv[1], timeout=3)
    sys.exit(0)
except urllib.error.HTTPError as e:
    sys.exit(0 if e.code < 500 else 1)
except Exception:
    sys.exit(1)
EOF
}

echo "=================================================="
echo " ToonCalc MVP tests  | mode: $MODE"
echo " API_BASE_URL = $API_BASE_URL"
echo " FRONTEND_URL = $FRONTEND_URL"
echo "=================================================="

status=0
check_api=0; check_ui=0
[[ "$MODE" == "api" || "$MODE" == "all" ]] && check_api=1
[[ "$MODE" == "ui"  || "$MODE" == "all" ]] && check_ui=1

if [[ $check_api == 1 ]]; then
  if reachable "$API_BASE_URL/api/health"; then echo "[ok] backend reachable"; else
    echo "[!!] backend NOT reachable at $API_BASE_URL"; status=3; fi
fi
if [[ $check_ui == 1 ]]; then
  if reachable "$FRONTEND_URL"; then echo "[ok] frontend reachable"; else
    echo "[!!] frontend NOT reachable at $FRONTEND_URL"; status=3; fi
fi
if [[ $status == 3 ]]; then
  echo "Start the missing server(s) and re-run. (Tests would otherwise be skipped.)"
  exit 3
fi

run() {
  local label="$1"; shift
  echo; echo "----- $label -----"
  "$PY" -m pytest "$@" -v -rA --color=yes "${ARGS[@]}" 2>&1 | tee "artifacts/${label}.log"
  local rc=${PIPESTATUS[0]}
  [[ $rc -ne 0 ]] && status=$rc
}
ARGS=("$@")

[[ $check_api == 1 ]] && run api test_api.py
[[ $check_ui == 1 ]] && run ui test_ui.py

echo
echo "=================================================="
if [[ $status == 0 ]]; then echo " RESULT: PASS"; else echo " RESULT: FAIL (exit $status)"; fi
echo " Logs/screenshots: $HERE/artifacts/"
echo "=================================================="
exit $status
