#!/usr/bin/env bash
# Hangar service control.
#   install    run Hangar in the background from login (launchd), restart it if it crashes
#   uninstall  remove the background service
#   start | stop | restart | status | logs | open
set -uo pipefail

LABEL="com.fotiventures.hangar"
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${HANGAR_PORT:-7777}"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOGDIR="$HOME/Library/Logs/Hangar"
LOG="$LOGDIR/hangar.log"
DOMAIN="gui/$(id -u)"
URL="http://localhost:$PORT"

say() { printf '  %s\n' "$*"; }
die() { printf '  ✖  %s\n' "$*" >&2; exit 1; }
esc() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }

loaded() { launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; }
up() { curl -s --max-time 2 -o /dev/null "http://127.0.0.1:$PORT/api/state"; }
wait_up() { for _ in $(seq 1 20); do up && return 0; sleep 0.5; done; return 1; }

write_plist() {
  local tsx="$REPO/node_modules/.bin/tsx"
  [ -e "$tsx" ] || die "Dependencies missing. Run: cd \"$REPO\" && pnpm install"
  command -v node >/dev/null 2>&1 || die "node isn't on your PATH."
  mkdir -p "$(dirname "$PLIST")" "$LOGDIR"
  # PATH is captured from the shell you run this in, so projects launched by the
  # service find pnpm/node exactly the way your Terminal does.
  cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$(esc "$tsx")</string>
    <string>src/server.ts</string>
  </array>
  <key>WorkingDirectory</key><string>$(esc "$REPO")</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$(esc "$PATH")</string>
    <key>HOME</key><string>$(esc "$HOME")</string>
    <key>PORT</key><string>$PORT</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>$(esc "$LOG")</string>
  <key>StandardErrorPath</key><string>$(esc "$LOG")</string>
</dict>
</plist>
EOF
}

cmd_install() {
  write_plist
  loaded && launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null
  launchctl bootstrap "$DOMAIN" "$PLIST" || die "launchctl couldn't load $PLIST"
  if wait_up; then
    say "Hangar is running → $URL"
    say "It starts at login and restarts itself if it crashes."
  else
    say "Service loaded but not answering yet. Check: $0 logs"
  fi
}

cmd_uninstall() {
  loaded && launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null
  rm -f "$PLIST"
  launchctl bootout "$DOMAIN/$LABEL.keeper" >/dev/null 2>&1 || true
  rm -f "$HOME/Library/LaunchAgents/$LABEL.keeper.plist"
  say "Background service removed."
}

cmd_start() {
  [ -f "$PLIST" ] || { cmd_install; return; }
  loaded || launchctl bootstrap "$DOMAIN" "$PLIST" 2>/dev/null
  launchctl kickstart "$DOMAIN/$LABEL" 2>/dev/null
  if wait_up; then say "Hangar is up → $URL"; else say "Starting… check: $0 logs"; fi
}

cmd_stop() {
  loaded && launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null
  say "Hangar stopped. Any projects it started were stopped with it."
}

cmd_restart() {
  if loaded; then
    launchctl kickstart -k "$DOMAIN/$LABEL"
    if wait_up; then say "Restarted → $URL"; else say "Restarting… check: $0 logs"; fi
  else
    cmd_start
  fi
}

cmd_status() {
  if loaded; then say "Service: loaded"; else say "Service: not loaded"; fi
  if up; then say "Server: answering at $URL"; else say "Server: not answering"; fi
}

cmd_logs() { mkdir -p "$LOGDIR"; touch "$LOG"; tail -n 80 -f "$LOG"; }

case "${1:-}" in
  install)   cmd_install ;;
  uninstall) cmd_uninstall ;;
  start)     cmd_start ;;
  stop)      cmd_stop ;;
  restart)   cmd_restart ;;
  status)    cmd_status ;;
  logs)      cmd_logs ;;
  open)      open "$URL" ;;
  *) echo "usage: $0 {install|uninstall|start|stop|restart|status|logs|open}"; exit 1 ;;
esac
