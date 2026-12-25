#!/usr/bin/env bash
# Start the OpenCode wake watcher on the phone (Termux / PRoot have no systemd).
# Safe to call from ~/.bashrc: does nothing if it is already running.
# Usage: bash deploy/phone-wake.sh [workdir]   (default ~/imprexa)
set -eu
. ~/.config/fed.env
DIR="$(cd "$(dirname "$0")/.." && pwd)"
export FED_WORKDIR="${1:-${FED_WORKDIR:-$HOME/imprexa}}"
pgrep -f "cli.js wake" >/dev/null && { echo "fed-wake already running"; exit 0; }
mkdir -p ~/.federation
nohup node "$DIR/dist/cli.js" wake --exec "bash $DIR/deploy/handlers/opencode.sh" --timeout 1800 \
  >> ~/.federation/wake.log 2>&1 &
echo "fed-wake started (pid $!), log ~/.federation/wake.log, workdir $FED_WORKDIR"
