# Changelog

All notable changes to the **Agent Federation** project will be documented in this file.

## 0.2.0 - 2026-12-18
### Added
- `FederationRelay`: HTTP store-and-forward relay for agents on different machines. It binds 127.0.0.1 and is reached over SSH. Per-agent hashed bearer tokens, refusal of spoofed senders, JSONL log with cursors, 30 s long-polling, idempotent envelope ids, 64 KiB cap.
- `RelayClient` with `send`, `reply`, `inbox`, `ack` and `health`.
- `fed` CLI: relay, token add, send, inbox, ack, health.
- `fed-mcp`: a dependency-free stdio MCP server (`federation_send`, `federation_inbox`, `federation_health`) for OpenCode, Claude Code and Ruflo.
- `deploy/fed-relay.service` systemd user unit; `docs/REMOTE_RELAY.md`.
- 8 relay tests (10 in total).

## 0.1.0 - 2026-11-26
- Initial UDS broker, client, Zod FIPA-ACL envelopes.
