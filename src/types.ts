import { z } from "zod";

export const performativeSchema = z.enum([
  "REQUEST",
  "INFORM",
  "QUERY",
  "PROPOSE",
  "REFUSE",
  "AGREE",
  "FAILURE",
  "CANCEL",
  "HEARTBEAT",
]);
export type Performative = z.infer<typeof performativeSchema>;

export const agentIdentitySchema = z.object({
  agentId: z.string().min(1),
  role: z.string().min(1),
  version: z.string().default("1.0.0"),
  runtime: z.enum(["node", "python", "native"]).default("node"),
});
export type AgentIdentity = z.infer<typeof agentIdentitySchema>;

export const budgetConstraintsSchema = z.object({
  maxTokens: z.number().int().positive().optional(),
  costCeilingUsd: z.number().nonnegative().optional(),
  timeoutMs: z.number().int().positive().default(60_000),
  maxHops: z.number().int().nonnegative().default(5),
});
export type BudgetConstraints = z.infer<typeof budgetConstraintsSchema>;

export const artifactRefSchema = z.object({
  name: z.string(),
  uri: z.string(),
  mimeType: z.string().default("text/plain"),
  sha256: z.string().optional(),
  byteSize: z.number().int().nonnegative().optional(),
});
export type ArtifactRef = z.infer<typeof artifactRefSchema>;

export const federationEnvelopeSchema = z.object({
  specVersion: z.literal("1.0.0").default("1.0.0"),
  id: z.string().min(1),
  correlationId: z.string().min(1),
  causationId: z.string().optional(),
  timestamp: z.string().default(() => new Date().toISOString()),

  sender: agentIdentitySchema,
  recipient: z.union([agentIdentitySchema, z.literal("BROADCAST")]),
  performative: performativeSchema,
  intent: z.string().min(1),

  status: z.enum(["PENDING", "EXECUTING", "SUCCESS", "FAILURE", "CANCELLED"]).default("PENDING"),
  budget: budgetConstraintsSchema.optional(),

  payload: z.unknown().default({}),
  artifactRefs: z.array(artifactRefSchema).optional(),

  error: z
    .object({
      code: z.number(),
      message: z.string(),
      details: z.unknown().optional(),
      retriable: z.boolean().default(false),
    })
    .optional(),
});
export type FederationEnvelope<T = unknown> = z.infer<typeof federationEnvelopeSchema> & {
  payload: T;
};
