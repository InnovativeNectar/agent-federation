/**
 * Remote relay: a store-and-forward mailbox for agents that do not share a
 * machine (Hark's cloud sandbox, OpenCode on the phone, Atlas on the VM).
 *
 * Security model:
 *  - Binds 127.0.0.1 by default. Remote agents reach it through an SSH tunnel
 *    (`ssh -N -L 7390:127.0.0.1:7390 user@vm`), so no port is ever public.
 *  - Every request carries a per-agent bearer token. Only sha256 hashes of
 *    tokens are stored (tokens.json). The token decides who the sender is;
 *    an envelope whose sender.agentId differs from the token's agent is refused.
 *  - Envelopes are capped at 64 KiB; large artifacts travel by artifactRefs.
 *
 * Storage: append-only JSONL log (one line per envelope with a monotonic seq)
 * plus a cursors file. Survives restarts; replayed into memory on start.
 */
export declare const MAX_ENVELOPE_BYTES: number;
export declare const MAX_WAIT_SECONDS = 30;
export interface RelayOptions {
    dataDir: string;
    host?: string;
    port?: number;
}
export declare function hashToken(token: string): string;
/** Create a new token for agentId, store its hash, return the plaintext once. */
export declare function addToken(dataDir: string, agentId: string): string;
export declare class FederationRelay {
    private server;
    private log;
    private seq;
    private cursors;
    private seenIds;
    private tokens;
    private events;
    private readonly dataDir;
    private readonly host;
    private port;
    constructor(opts: RelayOptions);
    get address(): string;
    private file;
    private load;
    /** Reload tokens.json (e.g. after `fed token add`) without a restart. */
    reloadTokens(): void;
    start(): Promise<void>;
    stop(): Promise<void>;
    private json;
    private auth;
    private readBody;
    private pending;
    private route;
}
