#!/usr/bin/env bash
# Runs one Worldseed service in the foreground for launchd (scripts/services.sh
# installs them): `backend` (Go server with Air hot reload on :8080) or `frontend`
# (Vite dev server with HMR on 127.0.0.1:5175, which the Tailscale sidecar proxies).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# launchd starts with a bare PATH: add Homebrew, Go tools and nvm's node.
NODE_BIN="$(ls -d "${HOME}"/.nvm/versions/node/*/bin 2>/dev/null | sort -V | tail -1 || true)"
export PATH="${HOME}/.local/bin:${HOME}/go/bin:${NODE_BIN}:/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

case "${1:-}" in
  backend)
    cd "${ROOT}/backend"
    exec air -c .air.toml
    ;;
  frontend)
    cd "${ROOT}/game/frontend"
    # Only this Mac (and the Tailscale sidecar through Docker) reaches the dev server.
    exec npx vite --port 5175 --strictPort --host 127.0.0.1
    ;;
  *)
    echo "usage: $0 backend|frontend" >&2
    exit 2
    ;;
esac
