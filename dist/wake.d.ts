import type { RelayClient } from "./relayClient.js";
import type { FederationEnvelope } from "./types.js";
/**
 * Wake daemon: long-polls the relay inbox and hands each envelope to a handler
 * command (an agent CLI such as `openclaw agent` or `opencode run`), so agents
 * react the moment a message lands instead of waiting to be prompted.
 *
 * Loop safety: only REQUEST / QUERY / PROPOSE get an automatic reply. Replies go
 * out as INFORM (or FAILURE), which wake the recipient but are never answered
 * automatically, and a hop counter in payload._hops caps any chain.
 */
export interface WakeOptions {
    client: RelayClient;
    self: string;
    /** Shell command; gets the rendered message on stdin, prints its reply on stdout. */
    handler: string;
    timeoutSeconds?: number;
    maxHops?: number;
    waitSeconds?: number;
    log?: (line: string) => void;
    /** Stop after the inbox is drained once (tests). */
    once?: boolean;
}
export declare function expectsReply(env: FederationEnvelope, maxHops: number): boolean;
export declare function renderMessage(env: FederationEnvelope, seq: number, reply: boolean): string;
export declare function runHandler(cmd: string, input: string, env: Record<string, string>, timeoutSeconds: number): Promise<{
    code: number | null;
    out: string;
    err: string;
}>;
export declare function wake(o: WakeOptions): Promise<void>;
