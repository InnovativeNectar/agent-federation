import { z } from "zod";
export declare const performativeSchema: z.ZodEnum<["REQUEST", "INFORM", "QUERY", "PROPOSE", "REFUSE", "AGREE", "FAILURE", "CANCEL", "HEARTBEAT"]>;
export type Performative = z.infer<typeof performativeSchema>;
export declare const agentIdentitySchema: z.ZodObject<{
    agentId: z.ZodString;
    role: z.ZodString;
    version: z.ZodDefault<z.ZodString>;
    runtime: z.ZodDefault<z.ZodEnum<["node", "python", "native"]>>;
}, "strip", z.ZodTypeAny, {
    agentId: string;
    role: string;
    version: string;
    runtime: "node" | "python" | "native";
}, {
    agentId: string;
    role: string;
    version?: string | undefined;
    runtime?: "node" | "python" | "native" | undefined;
}>;
export type AgentIdentity = z.infer<typeof agentIdentitySchema>;
export declare const budgetConstraintsSchema: z.ZodObject<{
    maxTokens: z.ZodOptional<z.ZodNumber>;
    costCeilingUsd: z.ZodOptional<z.ZodNumber>;
    timeoutMs: z.ZodDefault<z.ZodNumber>;
    maxHops: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    timeoutMs: number;
    maxHops: number;
    maxTokens?: number | undefined;
    costCeilingUsd?: number | undefined;
}, {
    maxTokens?: number | undefined;
    costCeilingUsd?: number | undefined;
    timeoutMs?: number | undefined;
    maxHops?: number | undefined;
}>;
export type BudgetConstraints = z.infer<typeof budgetConstraintsSchema>;
export declare const artifactRefSchema: z.ZodObject<{
    name: z.ZodString;
    uri: z.ZodString;
    mimeType: z.ZodDefault<z.ZodString>;
    sha256: z.ZodOptional<z.ZodString>;
    byteSize: z.ZodOptional<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    name: string;
    uri: string;
    mimeType: string;
    sha256?: string | undefined;
    byteSize?: number | undefined;
}, {
    name: string;
    uri: string;
    mimeType?: string | undefined;
    sha256?: string | undefined;
    byteSize?: number | undefined;
}>;
export type ArtifactRef = z.infer<typeof artifactRefSchema>;
export declare const federationEnvelopeSchema: z.ZodObject<{
    specVersion: z.ZodDefault<z.ZodLiteral<"1.0.0">>;
    id: z.ZodString;
    correlationId: z.ZodString;
    causationId: z.ZodOptional<z.ZodString>;
    timestamp: z.ZodDefault<z.ZodString>;
    sender: z.ZodObject<{
        agentId: z.ZodString;
        role: z.ZodString;
        version: z.ZodDefault<z.ZodString>;
        runtime: z.ZodDefault<z.ZodEnum<["node", "python", "native"]>>;
    }, "strip", z.ZodTypeAny, {
        agentId: string;
        role: string;
        version: string;
        runtime: "node" | "python" | "native";
    }, {
        agentId: string;
        role: string;
        version?: string | undefined;
        runtime?: "node" | "python" | "native" | undefined;
    }>;
    recipient: z.ZodUnion<[z.ZodObject<{
        agentId: z.ZodString;
        role: z.ZodString;
        version: z.ZodDefault<z.ZodString>;
        runtime: z.ZodDefault<z.ZodEnum<["node", "python", "native"]>>;
    }, "strip", z.ZodTypeAny, {
        agentId: string;
        role: string;
        version: string;
        runtime: "node" | "python" | "native";
    }, {
        agentId: string;
        role: string;
        version?: string | undefined;
        runtime?: "node" | "python" | "native" | undefined;
    }>, z.ZodLiteral<"BROADCAST">]>;
    performative: z.ZodEnum<["REQUEST", "INFORM", "QUERY", "PROPOSE", "REFUSE", "AGREE", "FAILURE", "CANCEL", "HEARTBEAT"]>;
    intent: z.ZodString;
    status: z.ZodDefault<z.ZodEnum<["PENDING", "EXECUTING", "SUCCESS", "FAILURE", "CANCELLED"]>>;
    budget: z.ZodOptional<z.ZodObject<{
        maxTokens: z.ZodOptional<z.ZodNumber>;
        costCeilingUsd: z.ZodOptional<z.ZodNumber>;
        timeoutMs: z.ZodDefault<z.ZodNumber>;
        maxHops: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        timeoutMs: number;
        maxHops: number;
        maxTokens?: number | undefined;
        costCeilingUsd?: number | undefined;
    }, {
        maxTokens?: number | undefined;
        costCeilingUsd?: number | undefined;
        timeoutMs?: number | undefined;
        maxHops?: number | undefined;
    }>>;
    payload: z.ZodDefault<z.ZodUnknown>;
    artifactRefs: z.ZodOptional<z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        uri: z.ZodString;
        mimeType: z.ZodDefault<z.ZodString>;
        sha256: z.ZodOptional<z.ZodString>;
        byteSize: z.ZodOptional<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        name: string;
        uri: string;
        mimeType: string;
        sha256?: string | undefined;
        byteSize?: number | undefined;
    }, {
        name: string;
        uri: string;
        mimeType?: string | undefined;
        sha256?: string | undefined;
        byteSize?: number | undefined;
    }>, "many">>;
    error: z.ZodOptional<z.ZodObject<{
        code: z.ZodNumber;
        message: z.ZodString;
        details: z.ZodOptional<z.ZodUnknown>;
        retriable: z.ZodDefault<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        code: number;
        message: string;
        retriable: boolean;
        details?: unknown;
    }, {
        code: number;
        message: string;
        details?: unknown;
        retriable?: boolean | undefined;
    }>>;
}, "strip", z.ZodTypeAny, {
    status: "FAILURE" | "PENDING" | "EXECUTING" | "SUCCESS" | "CANCELLED";
    specVersion: "1.0.0";
    id: string;
    correlationId: string;
    timestamp: string;
    sender: {
        agentId: string;
        role: string;
        version: string;
        runtime: "node" | "python" | "native";
    };
    recipient: {
        agentId: string;
        role: string;
        version: string;
        runtime: "node" | "python" | "native";
    } | "BROADCAST";
    performative: "REQUEST" | "INFORM" | "QUERY" | "PROPOSE" | "REFUSE" | "AGREE" | "FAILURE" | "CANCEL" | "HEARTBEAT";
    intent: string;
    causationId?: string | undefined;
    budget?: {
        timeoutMs: number;
        maxHops: number;
        maxTokens?: number | undefined;
        costCeilingUsd?: number | undefined;
    } | undefined;
    payload?: unknown;
    artifactRefs?: {
        name: string;
        uri: string;
        mimeType: string;
        sha256?: string | undefined;
        byteSize?: number | undefined;
    }[] | undefined;
    error?: {
        code: number;
        message: string;
        retriable: boolean;
        details?: unknown;
    } | undefined;
}, {
    id: string;
    correlationId: string;
    sender: {
        agentId: string;
        role: string;
        version?: string | undefined;
        runtime?: "node" | "python" | "native" | undefined;
    };
    recipient: {
        agentId: string;
        role: string;
        version?: string | undefined;
        runtime?: "node" | "python" | "native" | undefined;
    } | "BROADCAST";
    performative: "REQUEST" | "INFORM" | "QUERY" | "PROPOSE" | "REFUSE" | "AGREE" | "FAILURE" | "CANCEL" | "HEARTBEAT";
    intent: string;
    status?: "FAILURE" | "PENDING" | "EXECUTING" | "SUCCESS" | "CANCELLED" | undefined;
    specVersion?: "1.0.0" | undefined;
    causationId?: string | undefined;
    timestamp?: string | undefined;
    budget?: {
        maxTokens?: number | undefined;
        costCeilingUsd?: number | undefined;
        timeoutMs?: number | undefined;
        maxHops?: number | undefined;
    } | undefined;
    payload?: unknown;
    artifactRefs?: {
        name: string;
        uri: string;
        mimeType?: string | undefined;
        sha256?: string | undefined;
        byteSize?: number | undefined;
    }[] | undefined;
    error?: {
        code: number;
        message: string;
        details?: unknown;
        retriable?: boolean | undefined;
    } | undefined;
}>;
export type FederationEnvelope<T = unknown> = z.infer<typeof federationEnvelopeSchema> & {
    payload: T;
};
