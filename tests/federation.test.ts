import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { FederationBroker } from "../src/broker.js";
import { FederationClient } from "../src/client.js";
import { federationEnvelopeSchema } from "../src/types.js";

describe("Agent Federation Bus and Client", () => {
  const testSockPath = path.join(os.tmpdir(), `fed-test-${Date.now()}.sock`);
  let broker: FederationBroker;

  beforeAll(async () => {
    broker = new FederationBroker({ socketPath: testSockPath });
    await broker.start();
  });

  afterAll(async () => {
    await broker.stop();
    if (fs.existsSync(testSockPath)) {
      try {
        fs.unlinkSync(testSockPath);
      } catch {}
    }
  });

  it("validates standard FIPA/JSON-RPC envelopes", () => {
    const rawEnvelope = {
      specVersion: "1.0.0",
      id: "env-1",
      correlationId: "corr-1",
      sender: { agentId: "hark", role: "Primary Assistant" },
      recipient: { agentId: "antigravity", role: "Specialist" },
      performative: "REQUEST",
      intent: "compile_release",
      payload: { bookId: "alpha-1" },
    };

    const parsed = federationEnvelopeSchema.parse(rawEnvelope);
    expect(parsed.performative).toBe("REQUEST");
    expect(parsed.sender.agentId).toBe("hark");
    expect(parsed.status).toBe("PENDING");
  });

  it("enables bilateral communication between Hark and Antigravity", async () => {
    const hark = new FederationClient({
      identity: { agentId: "hark", role: "Strategic Orchestrator" },
      socketPath: testSockPath,
    });

    const antigravity = new FederationClient({
      identity: { agentId: "antigravity", role: "Specialist Implementer" },
      socketPath: testSockPath,
      onMessage: (envelope) => {
        if (envelope.performative === "REQUEST" && envelope.intent === "execute_build") {
          antigravity.reply(envelope, {
            performative: "INFORM",
            payload: { result: "build_success", durationMs: 1420 },
            artifactRefs: [
              {
                name: "output.epub",
                uri: "file:///storage/emulated/0/Download/ai-share/output.epub",
                mimeType: "application/epub+zip",
              },
            ],
          });
        }
      },
    });

    await hark.connect();
    await antigravity.connect();

    // Hark dispatches task to Antigravity
    const response = await hark.request(
      antigravity.identity,
      "execute_build",
      { target: "dist/release" },
      { timeoutMs: 5000 },
    );

    expect(response.performative).toBe("INFORM");
    expect((response.payload as { result: string }).result).toBe("build_success");
    expect(response.artifactRefs).toBeDefined();
    expect(response.artifactRefs![0].name).toBe("output.epub");

    await hark.disconnect();
    await antigravity.disconnect();
  });
});
