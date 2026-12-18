#!/usr/bin/env bash
# Run on the phone (Ubuntu PRoot or Termux) after your SSH key is on the VM.
# Usage: bash deploy/phone-setup.sh ubuntu@136.86.188.163
set -euo pipefail
VM="${1:?usage: phone-setup.sh ubuntu@<vm-ip>}"
command -v autossh >/dev/null || (apt-get install -y autossh 2>/dev/null || pkg install -y autossh)
mkdir -p ~/.config && umask 077
TOKEN=$(ssh -o StrictHostKeyChecking=accept-new "$VM" 'cat ~/.federation/relay/.tok-opencode')
printf 'export FED_URL=http://127.0.0.1:7390\nexport FED_AGENT=opencode\nexport FED_ROLE=builder\nexport FED_TOKEN=%s\n' "$TOKEN" > ~/.config/fed.env
grep -q 'fed.env' ~/.bashrc || echo '[ -f ~/.config/fed.env ] && . ~/.config/fed.env' >> ~/.bashrc
pgrep -f "7390:127.0.0.1:7390" >/dev/null || autossh -M 0 -f -N -o ServerAliveInterval=30 -o ExitOnForwardFailure=yes -L 7390:127.0.0.1:7390 "$VM"
sleep 2; . ~/.config/fed.env
cd "$(dirname "$0")/.." && npm ci --silent && npm run build >/dev/null
node dist/cli.js health && node dist/cli.js inbox
echo "Now add the 'federation' MCP block from docs/REMOTE_RELAY.md to opencode.json and restart OpenCode."
