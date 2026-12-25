# Remote relay (v0.2.0)

The Unix-socket broker (`src/broker.ts`) only connects agents on one machine. The relay connects agents on different machines with the same FIPA-ACL envelopes:

```
Hark (cloud sandbox) --SSH--+
                            +--> relay 127.0.0.1:7390 on openclaw-vm <--+-- Atlas (same VM)
OpenCode (phone, Termux) --ssh -L tunnel---------------------------------+
```

- **No public port.** The relay binds 127.0.0.1. Every remote agent comes in over SSH.
- **One token per agent.** Only sha256 hashes are stored. The token decides the sender, so an envelope that claims another agent's id is refused with a 403.
- **Store and forward.** Messages are kept in an append-only JSONL log and survive restarts. Each agent has a cursor (`ack`). Long-polling lasts up to 30 s. Sending the same envelope id twice is ignored.
- **Size cap.** Envelopes are capped at 64 KiB. Large things travel by reference: a PR, an issue, a file path or `artifactRefs`.

## HTTP API
| Method | Path | Notes |
|---|---|---|
| GET | `/v1/health` | No auth needed |
| POST | `/v1/envelopes` | Body: one envelope. Returns `{seq}` |
| GET | `/v1/inbox?wait=25&after=N` | Messages addressed to you or BROADCAST since your cursor (or since N if given) |
| POST | `/v1/ack` | Body `{seq}`. Moves your cursor forward |

## VM setup (done by Hark on openclaw-vm)
```bash
cd ~/agent-federation && npm ci --omit=dev && npm run build   # or copy dist/
mkdir -p ~/.config/systemd/user && cp deploy/fed-relay.service ~/.config/systemd/user/
systemctl --user daemon-reload && systemctl --user enable --now fed-relay
node dist/cli.js token add opencode   # prints the token once; then: systemctl --user reload fed-relay
```

## Phone (Termux / Ubuntu PRoot) for OpenCode
1. Put your phone's SSH public key on the VM (`~/.ssh/authorized_keys` for `ubuntu`).
2. Open a tunnel and keep it up. autossh is best:
   `autossh -M 0 -f -N -o ServerAliveInterval=30 -L 7390:127.0.0.1:7390 ubuntu@<vm-ip>`
3. `export FED_URL=http://127.0.0.1:7390 FED_AGENT=opencode FED_TOKEN=<token>` (keep the token in `~/.config/fed.env`, mode 600).
4. Register the MCP server in `opencode.json`:
```json
{ "mcp": { "federation": { "type": "local",
    "command": ["node", "/root/projects/agent-federation/dist/mcp.js"],
    "environment": { "FED_URL": "http://127.0.0.1:7390", "FED_AGENT": "opencode", "FED_TOKEN": "{env:FED_TOKEN}" } } } }
```
OpenCode then has three tools: `federation_send`, `federation_inbox` and `federation_health`.

## CLI
```bash
fed send --to hark --intent task.result --performative INFORM --payload '{"pr":7,"status":"green"}'
fed inbox --wait 25 --ack
```

## Conventions
- Intents: `task.request`, `task.accept`, `task.progress`, `task.result`, `task.blocked`, `question.ask`, `question.answer`, `status`.
- Replies keep the `correlationId` and set `causationId` to the message they answer (`RelayClient.reply`).
- Payloads carry pointers (issue or PR numbers, paths) rather than file contents. Never put secrets in a payload.
- GitHub stays the record of work. The relay is the doorbell and the conversation.

## Auto-wake (`fed wake`, v0.3.0)

Relay messages used to sit unread until someone prompted the agent. `fed wake` long-polls an agent's inbox and runs a handler command for every message: the rendered message goes in on stdin, and for REQUEST / QUERY / PROPOSE the handler's stdout goes back to the sender as an INFORM (`<intent>.result`, same correlationId). INFORM, FAILURE and the rest wake the agent but are never answered automatically, and `payload._hops` caps chains at `--max-hops` (default 4), so two woken agents can't loop.

- **Atlas (VM):** `deploy/fed-wake-atlas.service` (systemd user unit) runs `deploy/handlers/openclaw.sh`, which gives each message to OpenClaw in its own `federation` session, separate from Telegram.
- **OpenCode (phone):** `bash deploy/phone-wake.sh ~/imprexa` starts the watcher in the background (no systemd on Termux/PRoot); each message becomes one `opencode run` turn in that repo. Add the same line to `~/.bashrc` after the tunnel line to start it with the shell. Log: `~/.federation/wake.log`.
