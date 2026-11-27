# Changelog

All notable changes to the **Agent Federation** project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.1.0] - 2026-11-25

### Added
- **Local Unix Domain Socket Broker (`FederationBroker`)**:
  - Zero-network, battery-efficient IPC socket bus (`$HOME/.federation/bus.sock`, permissions `0600`).
  - Agent registration handshake (`agent.register` ➔ `agent.registered`) with alive registry tracking.
  - NACK failure notifications when target agents are unreachable.
- **Federation Client Library (`FederationClient`)**:
  - Request-response correlation with configurable timeout handling.
  - Bi-directional message passing with `request()`, `reply()`, and `send()` primitives.
  - Support for FIPA performatives (`REQUEST`, `INFORM`, `QUERY`, `PROPOSE`, `REFUSE`, `AGREE`, `FAILURE`, `CANCEL`, `HEARTBEAT`).
- **Epistemic Boundary Contract & Schemas**:
  - Zod schemas validating `FederationEnvelope`, `AgentIdentity`, `BudgetConstraints`, and `ArtifactRef`.
- **Architectural Documentation**:
  - Authored [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) detailing hybrid blackboard/proxy topologies, state compaction, and local mobile agent blueprints.
