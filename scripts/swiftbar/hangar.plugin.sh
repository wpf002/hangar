#!/usr/bin/env bash
# <xbar.title>Hangar</xbar.title>
# <xbar.desc>Foti Ventures flight line: what's airborne, launch and shut down projects.</xbar.desc>
# <swiftbar.hideAbout>true</swiftbar.hideAbout>
# <swiftbar.hideRunInTerminal>true</swiftbar.hideRunInTerminal>
# <swiftbar.hideLastUpdated>true</swiftbar.hideLastUpdated>
# <swiftbar.hideDisablePlugin>true</swiftbar.hideDisablePlugin>
# <swiftbar.hideSwiftBar>true</swiftbar.hideSwiftBar>
#
# Template: `scripts/hangarctl.sh menubar` fills in REPO and PORT and installs
# the result into your SwiftBar plugin folder as hangar.5s.sh (refreshes every 5s).

REPO="__REPO__"
PORT="__PORT__"
CTL="$REPO/scripts/hangarctl.sh"

OUT="$(/usr/bin/curl -s --max-time 2 "http://127.0.0.1:$PORT/api/menubar" 2>/dev/null)"

if [ -n "$OUT" ]; then
  printf '%s\n' "$OUT"
else
  echo "✈︎ | color=#7a8894"
  echo "---"
  echo "Hangar is offline | color=#7a8894"
  echo "Start Hangar | bash=/bin/bash param1=$CTL param2=start terminal=false refresh=true"
  echo "View Logs | bash=/bin/bash param1=$CTL param2=logs terminal=true"
fi
