import { type AgentIdentity, type FederationEnvelope, type Performative } from "./types.js";
export interface FederationClientOptions {
    identity: AgentIdentity;
    socketPath?: string;
    onMessage?: (envelope: FederationEnvelope) => void;
}
export declare class FederationClient {
    identity: AgentIdentity;
    private socketPath;
    private socket;
    private onMessage?;
    private pendingReplies;
    constructor(options: FederationClientOptions);
    connect(): Promise<void>;
    disconnect(): void;
    send(partial: Partial<FederationEnvelope> & {
        intent: string;
        performative: Performative;
    }): void;
    reply(original: FederationEnvelope, response: Partial<FederationEnvelope> & {
        performative: Performative;
        payload?: unknown;
    }): void;
    request(recipient: AgentIdentity, intent: string, payload: unknown, options?: number | {
        timeoutMs?: number;
    }): Promise<FederationEnvelope>;
    private handleIncoming;
}
