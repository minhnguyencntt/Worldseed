#!/usr/bin/env bash
# Runs the Worldseed frontend in the foreground for launchd (scripts/services.sh installs it):
# the Vite dev server with HMR on 127.0.0.1:5175, which the Tailscale sidecar proxies.
# It restarts by itself when the folder it serves changes (see below).
#
# Which code it serves: WORLDSEED_FRONTEND if set, else the newest Devion goal worktree that
# has game/frontend, else game/frontend in this checkout.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# launchd starts with a bare PATH: add Homebrew, Go tools and nvm's node.
# The Node version is the one pinned in .nvmrc (not the newest installed), so better-sqlite3 matches it.
NODE_VERSION="$(tr -d '[:space:]' < "${ROOT}/.nvmrc")"
NODE_BIN="$(ls -d "${HOME}/.nvm/versions/node/v${NODE_VERSION}"*/bin 2>/dev/null | sort -V | sed -n '$p' || true)"
export PATH="${HOME}/.local/bin:${HOME}/go/bin:${NODE_BIN}:/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

frontend_dir() {
  if [[ -n "${WORLDSEED_FRONTEND:-}" ]]; then echo "${WORLDSEED_FRONTEND}"; return; fi
  local wt
  wt="$(ls -dt "${ROOT}"/.devion/worktrees/goal-*/game/frontend 2>/dev/null | head -1 || true)"
  if [[ -n "${wt}" ]]; then echo "${wt}"; else echo "${ROOT}/game/frontend"; fi
}

case "${1:-}" in
  frontend)
    dir="$(frontend_dir)"
    echo "serving ${dir}"
    cd "${dir}"
    # Install when dependencies are missing or package-lock.json changed since the last install.
    if [[ ! -f node_modules/.package-lock.json || package-lock.json -nt node_modules/.package-lock.json ]]; then
      npm install --no-audit --no-fund
    fi
    cp "${ROOT}/deploy/vite.tailnet.config.ts" ./vite.tailnet.config.ts
    # Only this Mac (and the Tailscale sidecar through Docker) reaches the dev server.
    npx vite --config vite.tailnet.config.ts --port 5175 --strictPort --host 127.0.0.1 &
    vite_pid=$!
    trap 'kill "${vite_pid}" 2>/dev/null' EXIT TERM INT
    # Exit (launchd starts it again) when the served folder goes away or another one should be
    # served, e.g. a Devion goal worktree is created, or merged and removed.
    while kill -0 "${vite_pid}" 2>/dev/null; do
      sleep 10
      if [[ ! -d "${dir}" || "$(frontend_dir)" != "${dir}" ]]; then
        echo "frontend folder changed, restarting"
        exit 0
      fi
    done
    ;;
  *)
    echo "usage: $0 frontend" >&2
    exit 2
    ;;
esac
