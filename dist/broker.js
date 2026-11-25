import net from "node:net";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { federationEnvelopeSchema } from "./types.js";
export class FederationBroker {
    server = null;
    registry = new Map();
    socketPath;
    onEvent;
    constructor(options) {
        const defaultSock = path.join(process.env.HOME || "/tmp", ".federation", "bus.sock");
        this.socketPath = options?.socketPath || defaultSock;
        this.onEvent = options?.onEvent;
    }
    start() {
        return new Promise((resolve, reject) => {
            fs.mkdirSync(path.dirname(this.socketPath), { recursive: true });
            if (fs.existsSync(this.socketPath)) {
                try {
                    fs.unlinkSync(this.socketPath);
                }
                catch { }
            }
            this.server = net.createServer((socket) => {
                let buffer = "";
                socket.on("data", (chunk) => {
                    buffer += chunk.toString("utf8");
                    let boundary = buffer.indexOf("\n");
                    while (boundary !== -1) {
                        const line = buffer.slice(0, boundary).trim();
                        buffer = buffer.slice(boundary + 1);
                        if (line) {
                            try {
                                const parsed = JSON.parse(line);
                                const validated = federationEnvelopeSchema.parse(parsed);
                                this.handleMessage(socket, validated);
                            }
                            catch (err) {
                                console.error("[FederationBroker] Parse error:", err);
                            }
                        }
                        boundary = buffer.indexOf("\n");
                    }
                });
                socket.on("close", () => {
                    for (const [id, s] of this.registry.entries()) {
                        if (s === socket)
                            this.registry.delete(id);
                    }
                });
            });
            this.server.on("error", reject);
            this.server.listen(this.socketPath, () => {
                try {
                    fs.chmodSync(this.socketPath, 0o600);
                }
                catch { }
                resolve();
            });
        });
    }
    stop() {
        return new Promise((resolve) => {
            for (const socket of this.registry.values()) {
                if (!socket.destroyed) {
                    socket.destroy();
                }
            }
            this.registry.clear();
            if (this.server) {
                this.server.close(() => {
                    if (fs.existsSync(this.socketPath)) {
                        try {
                            fs.unlinkSync(this.socketPath);
                        }
                        catch { }
                    }
                    resolve();
                });
            }
            else {
                resolve();
            }
        });
    }
    handleMessage(socket, envelope) {
        if (this.onEvent) {
            this.onEvent(envelope);
        }
        // Register active agent identity
        if (envelope.sender?.agentId) {
            this.registry.set(envelope.sender.agentId, socket);
        }
        if (envelope.intent === "agent.register") {
            const ack = {
                specVersion: "1.0.0",
                id: crypto.randomUUID(),
                correlationId: envelope.correlationId,
                causationId: envelope.id,
                timestamp: new Date().toISOString(),
                sender: { agentId: "broker", role: "orchestrator", version: "1.0.0", runtime: "node" },
                recipient: envelope.sender,
                performative: "INFORM",
                intent: "agent.registered",
                status: "SUCCESS",
                payload: { registered: true },
            };
            socket.write(JSON.stringify(ack) + "\n");
            return;
        }
        if (envelope.recipient === "BROADCAST") {
            const payloadStr = JSON.stringify(envelope) + "\n";
            for (const [id, target] of this.registry.entries()) {
                if (id !== envelope.sender.agentId && !target.destroyed) {
                    target.write(payloadStr);
                }
            }
            return;
        }
        const targetId = envelope.recipient.agentId;
        const targetSocket = this.registry.get(targetId);
        if (targetSocket && !targetSocket.destroyed) {
            targetSocket.write(JSON.stringify(envelope) + "\n");
        }
        else {
            // Recipient unreachable: send nack failure back to sender
            const nack = {
                specVersion: "1.0.0",
                id: crypto.randomUUID(),
                correlationId: envelope.correlationId,
                causationId: envelope.id,
                timestamp: new Date().toISOString(),
                sender: { agentId: "broker", role: "orchestrator", version: "1.0.0", runtime: "node" },
                recipient: envelope.sender,
                performative: "FAILURE",
                intent: envelope.intent,
                status: "FAILURE",
                payload: { error: `Recipient agent '${targetId}' is unreachable or offline.` },
                error: {
                    code: 404,
                    message: `Agent ${targetId} not found in broker registry.`,
                    retriable: true,
                },
            };
            socket.write(JSON.stringify(nack) + "\n");
        }
    }
}
