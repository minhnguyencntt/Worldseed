#!/usr/bin/env bash
# Installs, removes and inspects the Worldseed launchd services, so the app keeps
# running (with hot reload) after the terminal or editor session that started it
# ends, and comes back after a login or a crash.
#
#   scripts/services.sh install    write ~/Library/LaunchAgents/local.worldseed.*.plist and start them
#   scripts/services.sh uninstall  stop and remove them
#   scripts/services.sh restart    restart both
#   scripts/services.sh status     show whether they run and answer
#   scripts/services.sh logs       follow both logs (logs/backend.log, logs/frontend.log)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
AGENTS="${HOME}/Library/LaunchAgents"
DOMAIN="gui/$(id -u)"
SERVICES=(backend frontend)
label() { echo "local.worldseed.$1"; }
plist() { echo "${AGENTS}/$(label "$1").plist"; }

write_plist() {
  local name="$1"
  mkdir -p "${AGENTS}" "${ROOT}/logs"
  cat >"$(plist "${name}")" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$(label "${name}")</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${ROOT}/scripts/service.sh</string>
    <string>${name}</string>
  </array>
  <key>WorkingDirectory</key><string>${ROOT}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>${ROOT}/logs/${name}.log</string>
  <key>StandardErrorPath</key><string>${ROOT}/logs/${name}.log</string>
</dict>
</plist>
PLIST
}

case "${1:-status}" in
  install)
    for s in "${SERVICES[@]}"; do
      launchctl bootout "${DOMAIN}/$(label "${s}")" 2>/dev/null || true
      write_plist "${s}"
      launchctl bootstrap "${DOMAIN}" "$(plist "${s}")"
      echo "installed $(label "${s}")"
    done
    ;;
  uninstall)
    for s in "${SERVICES[@]}"; do
      launchctl bootout "${DOMAIN}/$(label "${s}")" 2>/dev/null || true
      rm -f "$(plist "${s}")"
      echo "removed $(label "${s}")"
    done
    ;;
  restart)
    for s in "${SERVICES[@]}"; do launchctl kickstart -k "${DOMAIN}/$(label "${s}")"; done
    ;;
  status)
    for s in "${SERVICES[@]}"; do
      if launchctl print "${DOMAIN}/$(label "${s}")" >/dev/null 2>&1; then
        state="$(launchctl print "${DOMAIN}/$(label "${s}")" | awk -F'= ' '/^\tstate/ {print $2; exit}')"
        echo "${s}: ${state:-loaded}"
      else
        echo "${s}: not installed"
      fi
    done
    api=8080; port=5175
    echo "backend  http://127.0.0.1:${api}/ -> $(curl -s -m 3 -o /dev/null -w '%{http_code}' "http://127.0.0.1:${api}/api/v1/worlds")"
    echo "frontend http://127.0.0.1:${port}/ -> $(curl -s -m 3 -o /dev/null -w '%{http_code}' "http://127.0.0.1:${port}/")"
    ;;
  logs)
    tail -n 50 -F "${ROOT}/logs/backend.log" "${ROOT}/logs/frontend.log"
    ;;
  *)
    echo "usage: $0 install|uninstall|restart|status|logs" >&2
    exit 2
    ;;
esac
