# Architectural Blueprint: AI Agent Federation (Human ↔ Hark ↔ Specialist Agents)

**Target Environment:** Local-first, Resource-constrained Android / Termux (`aarch64`), Sandboxed Multi-Agent Runtime  
**Status:** Approved Architectural Specification  

---

## 1. Executive Summary

As agentic systems transition from isolated reasoning loops to collaborative federations, the architecture must balance **cognitive decoupling**, **resilient state synchronization**, and **strict budget governance**. This document formalizes the architectural standard for federating a lead orchestrator agent (**Hark**) with specialized task agents (e.g. Antigravity Book Studio Lead, Coder, Auditor, Shell Executor, Researcher) and the human operator.

We evaluate three foundational topologies, synthesize historical distributed agent protocols (**FIPA-ACL**) with modern protocols (**Model Context Protocol [MCP]**, **JSON-RPC 2.0**), specify context compaction and conflict-resolution mechanics, and present an optimized, zero-daemon implementation blueprint engineered specifically for Android/Termux environments.

---

## 2. Federation Topologies: Trade-Off Analysis & Synthesis

```
TOPOLOGY A: Hierarchical Relay        TOPOLOGY B: Blackboard / Event Log       TOPOLOGY C: P2P Mesh with MCP
     [ Human ]                                    [ Human ]                               [ Human ]
        │                                             │                                       │
     [ Hark ] (Lead Orchestrator)               [ Hark ] (Lead)                            [ Hark ]
    ┌───┼───┐                                         │                                      ▲ │
    ▼   ▼   ▼                                         ▼                                      │ ▼
 [Sub1][Sub2][Sub3]                         ┌────────────────────┐                   [Sub 1] ◄─► [Sub 2]
 (Specialists report only to Hark)          │ Shared SQLite WAL  │                   (Direct negotiation via
                                            │ / Git Event Bus    │                    Agent Cards & JSON-RPC)
                                            └────────────────────┘
                                              ▲   ▲        ▲
                                              │   │        │
                                           [Sub1][Sub2]  [Sub3]
```

### 2.1 Detailed Topology Comparison

| Dimension | 1. Hierarchical Proxy / Relay | 2. Shared Blackboard (SQLite/Git) | 3. Decentralized P2P Mesh |
| :--- | :--- | :--- | :--- |
| **Control Model** | Centralized in Lead (Hark) | Asynchronous / Event-Driven | Autonomous / Peer Consensus |
| **Cognitive Load on Hark**| High (aggregates & translates all) | Low (subscribers self-filter) | Moderate (coordinates discovery) |
| **Latency Profile** | Low-to-Medium (sync/streaming) | Eventual / Polling or Push (ms) | Variable (multi-hop negotiation) |
| **Token Overhead** | High amplification without filtering | Minimal (diffs & citations only) | High (negotiation & schema matching) |
| **Crash Resilience** | Fragile if Hark crashes mid-flight | **Highest** (persistent on disk) | Moderate (state partitioned) |
| **Termux Feasibility** | **Excellent** (single process or child) | **Superior** (SQLite WAL local file)| Complex (socket matrix & discovery) |

### 2.2 Recommended Hybrid Topology: "Hierarchical Control with Blackboard Memory"
For a local-first system running on Termux, a pure P2P mesh incurs unnecessary negotiation token overhead and socket management strain, while a pure Hierarchical Relay risks single-point-of-failure context bottlenecks.

**The Golden Pattern:**  
- **Control Plane:** Strict **Hierarchical Proxy** (Human ↔ Hark ↔ Specialists). Hark serves as the sole interface to the human, enforcing goal decomposition, task delegation, and synthesis.
- **Data & Event Plane:** **Shared Blackboard over SQLite WAL**. All state transitions, artifacts, run traces, and context snapshots are logged immutably. Hark does not pass multi-megabyte payloads in prompt contexts; it passes pointers (URIs / content hashes) to the local blackboard.

---

## 3. Protocol Standards & Message Envelopes

### 3.1 Bridging FIPA-ACL and Modern MCP / JSON-RPC 2.0
The Foundation for Intelligent Physical Agents Agent Communication Language (**FIPA-ACL**, IEEE 2002) pioneered agent communication speech acts. Modern LLM systems often reinvent these poorly using unstructured natural language. We map FIPA-ACL performatives directly onto JSON-RPC 2.0 / MCP primitives:

| FIPA-ACL Performative | Modern Equivalent / MCP Verb | Semantic Meaning in Federation |
| :--- | :--- | :--- |
| **REQUEST** | `tools/call` (Task Delegation) | Hark instructs Specialist to run a task |
| **CFP** (Call For Proposals) | `prompts/get` (Bidding/Routing)| Hark queries agent capabilities & cost |
| **PROPOSE / REFUSE** | `tool/result` (Accept/Decline) | Specialist bids capability/budget or nack |
| **AGREE** | `rpc.ack` | Hark accepts proposal & commits budget |
| **INFORM** | `notifications/message` (Event) | Specialist reports progress or artifact |
| **FAILURE** | `error` (RPC Error Response) | Specialist encounters terminal breakdown |
| **CANCEL** | `$/cancelRequest` (Abort) | Hark aborts runaway execution loop |

### 3.2 Production-Grade Message Envelope (TypeScript)

```typescript
export type Performative = 
  | 'REQUEST' 
  | 'INFORM' 
  | 'QUERY' 
  | 'PROPOSE' 
  | 'REFUSE' 
  | 'AGREE' 
  | 'FAILURE' 
  | 'CANCEL' 
  | 'HEARTBEAT';

export interface AgentIdentity {
  agentId: string;       // e.g. "hark-orchestrator", "book-studio-lead"
  role: string;          // e.g. "orchestrator" | "researcher" | "executor"
  version: string;       // SemVer
  runtime: 'node' | 'python' | 'native';
}

export interface BudgetConstraints {
  maxTokens?: number;
  costCeilingUsd?: number;
  timeoutMs: number;
  maxHops: number;       // Recursion / loop prevention
}

export interface FederationEnvelope<T = unknown> {
  specVersion: '1.0.0';
  id: string;                    // UUIDv7 (time-ordered)
  correlationId: string;         // Root Task ID initiated by human or Hark
  causationId?: string;          // Immediate parent message ID
  timestamp: string;             // ISO-8601 UTC

  sender: AgentIdentity;
  recipient: AgentIdentity | 'BROADCAST';
  performative: Performative;
  intent: string;                // e.g., "code.refactor", "fs.read", "plan.synthesize"

  status: 'PENDING' | 'EXECUTING' | 'SUCCESS' | 'FAILURE' | 'CANCELLED';
  budget?: BudgetConstraints;

  payload: T;
  artifactRefs?: Array<{
    name: string;
    uri: string;                 // e.g., file:///data/... or hash://sha256:...
    mimeType: string;
    sha256: string;
    byteSize: number;
  }>;

  error?: {
    code: number;
    message: string;
    details?: unknown;
    retriable: boolean;
  };
}
```

---

## 4. State, Context & Memory Handoff

When coordinating heterogeneous agents (e.g., Antigravity CLI, Hark, and external specialist sub-processes), naively forwarding entire conversation histories causes context bloat and token waste.

### 4.1 Context Compaction: Epistemic Boundary Handoff
Instead of passing full transcript histories, the federation implements the **Epistemic Boundary Pattern**:

```
[ Raw Human Transcript ] (24k tokens)
           │
           ▼
┌───────────────────────────────┐
│ Hark: Context Extractor       │ ── extracts ──► 1. Target Goal State
│ (Epistemic Distillation)      │                 2. Strict Constraints (Forbidden paths, tech stack)
└───────────────────────────────┘                 3. File Manifest & Anchors (file paths + line refs)
           │
           ▼
[ Distilled Task Frame ] (< 1.5k tokens)
           │
           ▼
┌───────────────────────────────┐
│ Specialist Agent Execution    │ ── produces ──► Concrete Diff / Verification Results
└───────────────────────────────┘
```

#### Rules for Epistemic Distillation:
1. **Never pass historical conversation turns** between Hark and Subagents.
2. **Task Delegation Frame** must contain exactly four sections:
   - **Target Goal**: Unambiguous condition of satisfaction.
   - **Environment Matrix**: Workdir, permissions, OS (`Termux/aarch64`), CLI tools available.
   - **Pointers**: Relative/absolute paths to relevant files; never paste entire files into prompt text when local filesystem tools exist.
   - **Boundaries**: Forbidden commands (e.g., `git push --force`, `rm -rf /`).
3. **Structured Returns**: Specialists return a `ResultSummary` (< 500 tokens) + `ArtifactManifest`.

### 4.2 Artifact Passing: Pass-by-Reference & CAS (Content-Addressed Storage)
- **Local Filesystem as the Zero-Cost Bus**: Since all agents run co-located within Android/Termux, the filesystem is the optimal shared memory.
- Large results (build logs, scraped datasets, AST dumps) are written directly to `$HOME/ai-share` or `.federation/artifacts/<sha256>`.
- The receiving agent reads on-demand, streaming byte offsets if needed rather than loading entire blobs into memory.

---

## 5. End-to-End Orchestration Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Human as Human Operator
    participant Hark as Hark (Lead Orchestrator)
    participant Broker as UDS / SQLite Bus
    participant Spec as Specialist (e.g. Book Studio Lead)
    participant FS as Termux Filesystem / SQLite

    Human->>Hark: "Audit repository security and refactor auth handlers"
    Note over Hark: Intent Analysis & Task Graph Construction<br/>(Epistemic Distillation)
    
    Hark->>FS: Snapshot initial state & generate taskId
    Hark->>Broker: REQUEST (intent: "code.audit", budget: 4000 tok)
    Broker->>Spec: Dispatch envelope via UDS
    
    Note over Spec: Specialist executes locally<br/>Reads targeted file paths directly
    Spec->>FS: Writes patch file to ~/.federation/artifacts/patch-123.diff
    
    Spec->>Broker: INFORM (status: "SUCCESS", artifactRef: "patch-123.diff")
    Broker->>Hark: Deliver specialist completion envelope
    
    Note over Hark: Hark validates diff against security baseline<br/>OCC hash check verification
    Hark->>FS: Commits verified patch or applies merge
    Hark->>Human: Concise executive synthesis + diff preview
```
