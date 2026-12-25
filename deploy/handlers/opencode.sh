#!/usr/bin/env bash
# fed wake handler for OpenCode (phone): runs one headless OpenCode turn per message.
# FED_WORKDIR is the repo OpenCode works in (default ~/imprexa).
set -euo pipefail
cd "${FED_WORKDIR:-$HOME/imprexa}"
msg=$(cat)
opencode run "$msg" 2>/dev/null
