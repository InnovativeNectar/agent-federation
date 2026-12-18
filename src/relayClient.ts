import crypto from "node:crypto";
import {
  federationEnvelopeSchema,
  type AgentIdentity,
  type FederationEnvelope,
  type Performative,
} from "./types.js";

export interface RelayClientOptions {
  url: string; // e.g. http://127.0.0.1:7390 (through an SSH tunnel)
  token: string;
  identity: AgentIdentity;
}

export interface SendOptions {
  to: string | "BROADCAST";
  toRole?: string;
  performative: Performative;
  intent: string;
  payload?: unknown;
  correlationId?: string;
  causationId?: string;
  status?: FederationEnvelope["status"];
  artifactRefs?: FederationEnvelope["artifactRefs"];
}

export interface InboxResult {
  cursor: number;
  envelopes: Array<{ seq: number; envelope: FederationEnvelope }>;
}

export class RelayClient {
  constructor(private readonly opts: RelayClientOptions) {}

  private async call<T>(method: string, path: string, body?: unknown, timeoutMs = 40_000): Promise<T> {
    const res = await fetch(new URL(path, this.opts.url), {
      method,
      headers: { authorization: `Bearer ${this.opts.token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    const data = text ? (JSON.parse(text) as unknown) : {};
    if (!res.ok) {
      const msg = (data as { error?: { message?: string } }).error?.message ?? res.statusText;
      throw new Error(`relay ${res.status}: ${msg}`);
    }
    return data as T;
  }

  envelope(o: SendOptions): FederationEnvelope {
    const id = crypto.randomUUID();
    return federationEnvelopeSchema.parse({
      specVersion: "1.0.0",
      id,
      correlationId: o.correlationId ?? id,
      causationId: o.causationId,
      timestamp: new Date().toISOString(),
      sender: this.opts.identity,
      recipient: o.to === "BROADCAST" ? "BROADCAST" : { agentId: o.to, role: o.toRole ?? "agent" },
      performative: o.performative,
      intent: o.intent,
      status: o.status ?? "PENDING",
      payload: o.payload ?? {},
      artifactRefs: o.artifactRefs,
    }) as FederationEnvelope;
  }

  async send(o: SendOptions): Promise<{ seq: number; id: string }> {
    const env = this.envelope(o);
    const r = await this.call<{ seq: number }>("POST", "/v1/envelopes", env);
    return { seq: r.seq, id: env.id };
  }

  /** Reply to an envelope, keeping its correlationId and linking causationId. */
  async reply(to: FederationEnvelope, o: Omit<SendOptions, "to" | "correlationId" | "causationId">) {
    const target = to.sender;
    return this.send({ ...o, to: target.agentId, toRole: target.role, correlationId: to.correlationId, causationId: to.id });
  }

  inbox(opts: { after?: number; waitSeconds?: number } = {}): Promise<InboxResult> {
    const q = new URLSearchParams();
    if (opts.after !== undefined) q.set("after", String(opts.after));
    if (opts.waitSeconds) q.set("wait", String(opts.waitSeconds));
    return this.call<InboxResult>("GET", `/v1/inbox?${q}`, undefined, ((opts.waitSeconds ?? 0) + 10) * 1000);
  }

  ack(seq: number): Promise<{ cursor: number }> {
    return this.call("POST", "/v1/ack", { seq });
  }

  async health(): Promise<{ ok: boolean; agents: number }> {
    const res = await fetch(new URL("/v1/health", this.opts.url), { signal: AbortSignal.timeout(10_000) });
    return (await res.json()) as { ok: boolean; agents: number };
  }
}

/** Build a client from FED_URL, FED_TOKEN, FED_AGENT, FED_ROLE. */
export function relayClientFromEnv(env: NodeJS.ProcessEnv = process.env): RelayClient {
  const url = env.FED_URL ?? "http://127.0.0.1:7390";
  const token = env.FED_TOKEN;
  const agentId = env.FED_AGENT;
  if (!token || !agentId) throw new Error("set FED_TOKEN and FED_AGENT (and FED_URL if not http://127.0.0.1:7390)");
  return new RelayClient({
    url,
    token,
    identity: { agentId, role: env.FED_ROLE ?? "agent", version: "1.0.0", runtime: "node" },
  });
}
