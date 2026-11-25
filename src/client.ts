import net from "node:net";
import path from "node:path";
import crypto from "node:crypto";
import {
  federationEnvelopeSchema,
  type AgentIdentity,
  type FederationEnvelope,
  type Performative,
} from "./types.js";

export interface FederationClientOptions {
  identity: AgentIdentity;
  socketPath?: string;
  onMessage?: (envelope: FederationEnvelope) => void;
}

export class FederationClient {
  public identity: AgentIdentity;
  private socketPath: string;
  private socket: net.Socket | null = null;
  private onMessage?: (envelope: FederationEnvelope) => void;
  private pendingReplies = new Map<string, (env: FederationEnvelope) => void>();

  constructor(options: FederationClientOptions) {
    this.identity = options.identity;
    const defaultSock = path.join(
      process.env.HOME || "/tmp",
      ".federation",
      "bus.sock",
    );
    this.socketPath = options.socketPath || defaultSock;
    this.onMessage = options.onMessage;
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = net.createConnection(this.socketPath, () => {
        const regId = crypto.randomUUID();
        this.pendingReplies.set(regId, () => {
          resolve();
        });

        // Send initial heartbeat registration
        this.send({
          id: regId,
          correlationId: "sys-init",
          timestamp: new Date().toISOString(),
          sender: this.identity,
          recipient: "BROADCAST",
          performative: "HEARTBEAT",
          intent: "agent.register",
          status: "SUCCESS",
          payload: { capabilities: [this.identity.role] },
        });
      });

      this.socket.on("error", reject);

      let buffer = "";
      this.socket.on("data", (chunk) => {
        buffer += chunk.toString("utf8");
        let boundary = buffer.indexOf("\n");
        while (boundary !== -1) {
          const line = buffer.slice(0, boundary).trim();
          buffer = buffer.slice(boundary + 1);
          if (line) {
            try {
              const parsed = JSON.parse(line);
              const env = federationEnvelopeSchema.parse(parsed) as FederationEnvelope;
              this.handleIncoming(env);
            } catch (err) {
              console.error("[FederationClient] Inbound message error:", err);
            }
          }
          boundary = buffer.indexOf("\n");
        }
      });
    });
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
  }

  send(partial: Partial<FederationEnvelope> & { intent: string; performative: Performative }): void {
    if (!this.socket || this.socket.destroyed) {
      throw new Error("Client socket not connected.");
    }
    const envelope: FederationEnvelope = {
      specVersion: "1.0.0",
      id: partial.id || crypto.randomUUID(),
      correlationId: partial.correlationId || crypto.randomUUID(),
      causationId: partial.causationId,
      timestamp: partial.timestamp || new Date().toISOString(),
      sender: this.identity,
      recipient: partial.recipient || "BROADCAST",
      performative: partial.performative,
      intent: partial.intent,
      status: partial.status || "PENDING",
      budget: partial.budget,
      payload: partial.payload ?? {},
      artifactRefs: partial.artifactRefs,
      error: partial.error,
    };

    this.socket.write(JSON.stringify(envelope) + "\n");
  }

  reply(
    original: FederationEnvelope,
    response: Partial<FederationEnvelope> & { performative: Performative; payload?: unknown },
  ): void {
    this.send({
      id: crypto.randomUUID(),
      correlationId: original.correlationId,
      causationId: original.id,
      recipient: original.sender,
      performative: response.performative,
      intent: original.intent,
      status: response.status || "SUCCESS",
      payload: response.payload ?? {},
      artifactRefs: response.artifactRefs,
      error: response.error,
    });
  }

  request(
    recipient: AgentIdentity,
    intent: string,
    payload: unknown,
    options?: number | { timeoutMs?: number },
  ): Promise<FederationEnvelope> {
    const timeoutMs =
      typeof options === "number" ? options : (options?.timeoutMs ?? 15_000);

    return new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => {
        this.pendingReplies.delete(id);
        reject(new Error(`Request timed out after ${timeoutMs}ms (intent: ${intent})`));
      }, timeoutMs);

      this.pendingReplies.set(id, (reply) => {
        clearTimeout(timer);
        this.pendingReplies.delete(id);
        if (reply.status === "FAILURE") {
          reject(new Error(reply.error?.message || "Federation task failed."));
        } else {
          resolve(reply);
        }
      });

      this.send({
        id,
        recipient,
        performative: "REQUEST",
        intent,
        payload,
      });
    });
  }

  private handleIncoming(envelope: FederationEnvelope) {
    if (envelope.causationId && this.pendingReplies.has(envelope.causationId)) {
      const handler = this.pendingReplies.get(envelope.causationId);
      if (handler) handler(envelope);
    }

    if (this.onMessage) {
      this.onMessage(envelope);
    }
  }
}
