#!/bin/bash
set -euo pipefail
umask 077
source_dir="$(cd "$(dirname "$0")" && pwd)"
label=local.ch-progress-island.panel
target="$HOME/Library/Application Support/SessionIsland"
agent="$HOME/Library/LaunchAgents/$label.plist"
domain="gui/$(id -u)"

stop_panel() {
  if launchctl print "$domain/$label" >/dev/null 2>&1; then
    launchctl bootout "$domain/$label"
  fi
}

if [[ "$#" == 1 && "$1" == '--uninstall' ]]; then
  stop_panel
  rm -f "$agent" "$target/SessionIsland" "$target/panel.sock"
  exit 0
fi

mkdir -p "$target" "$HOME/Library/LaunchAgents"
chmod 700 "$target"
build="$(mktemp -d "$target/build.XXXXXX")"
trap 'rm -f "$build/SessionIsland" "$build/agent.plist"; rmdir "$build"' EXIT
xcrun swiftc -O "$source_dir/SessionIsland.swift" -o "$build/SessionIsland"
plutil -create xml1 "$build/agent.plist"
plutil -insert Label -string "$label" "$build/agent.plist"
plutil -insert ProgramArguments -array "$build/agent.plist"
plutil -insert ProgramArguments.0 -string "$target/SessionIsland" "$build/agent.plist"
plutil -insert KeepAlive -bool YES "$build/agent.plist"
plutil -insert ThrottleInterval -integer 15 "$build/agent.plist"
plutil -lint "$build/agent.plist"
stop_panel
mv -f "$build/SessionIsland" "$target/SessionIsland"
mv -f "$build/agent.plist" "$agent"
launchctl bootstrap "$domain" "$agent"
