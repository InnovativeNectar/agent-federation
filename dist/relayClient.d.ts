import { type AgentIdentity, type FederationEnvelope, type Performative } from "./types.js";
export interface RelayClientOptions {
    url: string;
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
    envelopes: Array<{
        seq: number;
        envelope: FederationEnvelope;
    }>;
}
export declare class RelayClient {
    private readonly opts;
    constructor(opts: RelayClientOptions);
    private call;
    envelope(o: SendOptions): FederationEnvelope;
    send(o: SendOptions): Promise<{
        seq: number;
        id: string;
    }>;
    /** Reply to an envelope, keeping its correlationId and linking causationId. */
    reply(to: FederationEnvelope, o: Omit<SendOptions, "to" | "correlationId" | "causationId">): Promise<{
        seq: number;
        id: string;
    }>;
    inbox(opts?: {
        after?: number;
        waitSeconds?: number;
    }): Promise<InboxResult>;
    ack(seq: number): Promise<{
        cursor: number;
    }>;
    health(): Promise<{
        ok: boolean;
        agents: number;
    }>;
}
/** Build a client from FED_URL, FED_TOKEN, FED_AGENT, FED_ROLE. */
export declare function relayClientFromEnv(env?: NodeJS.ProcessEnv): RelayClient;
