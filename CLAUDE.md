# Agent Federation Core
Local-first, resource-efficient multi-agent federation bus and orchestration runtime connecting lead orchestrator Hark with specialist execution agents over Unix Domain Sockets and SQLite WAL.

## Stack & Commands
- Language / Framework: TypeScript (Node.js 20+ / 24+ ESM)
- Package manager: npm
- Install: `npm install`
- Dev / Broker: `npm run broker`
- Test: `npm test`
- Lint / Format: `npm run lint`
- Typecheck: `npm run typecheck`
- Build: `npm run build`

## Workflow
- For any non-trivial task (3+ steps, architectural decisions, or protocol changes): enter plan mode first. Write a clear plan (goal, steps, risks, verification strategy) and get explicit approval before editing files.
- Prefer subagents for exploration, searching large codebases, or independent subtasks so the main context stays clean.
- Break work into phases; each phase ends with verification.
- If implementation goes sideways, re-plan from scratch instead of endless patching.

## Conventions
- Strict TypeScript: no `any` types; validate all message envelopes using Zod schemas.
- Communication Model: Use FIPA-ACL speech act performatives (`REQUEST`, `INFORM`, `QUERY`, `PROPOSE`, `REFUSE`, `FAILURE`, `CANCEL`, `HEARTBEAT`).
- Epistemic Boundary Handoff: Never forward raw conversational transcripts between agents. Pass distilled 4-part task frames: Target Goal, Environment Matrix, Pointers (file URIs), and Boundaries.
- Pass-by-Reference: Keep message payloads under 4KB. Large datasets, diffs, and artifacts must be staged to disk and passed via `artifactRefs`.
- Transport: Prefer Unix Domain Sockets (`.federation/bus.sock`) or SQLite WAL queues over local TCP to avoid Android port conflicts.
- Continuous Git Push & Sync: Always commit and push changes to `origin main` frequently. Never leave finished milestones unpushed.
- Versioning & Changelogs: Follow SemVer. Update `package.json` versions and document changes in `CHANGELOG.md`. Mirror specs to `/storage/emulated/0/Download/ai-share`.
- Never use busy-wait polling loops; use event-driven listeners or file triggers.

## Verification (mandatory)
- Before claiming any task is complete: run tests, typecheck, and build. All must pass.
- Prefer writing or updating tests for new behavior. Reproduce bugs with a failing test before fixing.
- If the request implies “it should work,” prove it end-to-end. Do not just assert success.
- Say “I believe this is done pending verification of X” when full proof isn’t possible yet.

## Bugs & Corrections
- Reproduce the issue (ideally with a failing test that fails for the correct reason) before writing a fix.
- After any human correction: update this CLAUDE.md with a concise rule that would have prevented the mistake.

## Self-Improvement
- This file is a living contract. Ruthlessly prune outdated, duplicate, or low-value rules.
- Every rule here should exist because it prevented a real mistake or enforces a team decision not obvious from the code.
- Prefer negative/precise constraints (“Never do X”) over vague preferences when they matter.

## Notes
- See `docs/ARCHITECTURE.md` for full federation topology, protocol specifications, and sequence diagrams.
- Keep this file short. Larger files reduce adherence.
