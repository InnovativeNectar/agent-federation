import { type FederationEnvelope } from "./types.js";
export interface BrokerOptions {
    socketPath?: string;
    onEvent?: (envelope: FederationEnvelope) => void;
}
export declare class FederationBroker {
    private server;
    private registry;
    private socketPath;
    private onEvent?;
    constructor(options?: BrokerOptions);
    start(): Promise<void>;
    stop(): Promise<void>;
    private handleMessage;
}
