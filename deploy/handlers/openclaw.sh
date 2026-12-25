#!/usr/bin/env bash
# fed wake handler for OpenClaw (Atlas): message on stdin, reply text on stdout.
# Uses its own session so relay traffic never mixes with the Telegram chat.
set -euo pipefail
f=$(mktemp); trap 'rm -f "$f"' EXIT
cat > "$f"
openclaw agent --agent main --session-id "${OPENCLAW_FED_SESSION:-federation}" \
  --message-file "$f" --json --timeout "${OPENCLAW_FED_TIMEOUT:-540}" 2>/dev/null |
node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
  const i=s.indexOf("{"); if(i<0){process.stdout.write(s.trim());return}
  const find=x=>{ if(x&&typeof x==="object"){
      if(x.terminalReply&&typeof x.terminalReply==="object"&&x.terminalReply.text) return x.terminalReply.text;
      if(typeof x.finalAssistantMessageRawText==="string") return x.finalAssistantMessageRawText;
      for(const v of Object.values(x)){const r=find(v); if(r) return r} } return null };
  try{process.stdout.write((find(JSON.parse(s.slice(i)))||"").trim())}catch{process.stdout.write(s.slice(-4000).trim())}
});'
