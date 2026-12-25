import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FederationRelay, addToken } from "../src/relay.js";
import { RelayClient } from "../src/relayClient.js";
import { wake } from "../src/wake.js";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "fed-wake-"));
let relay: FederationRelay;
let hark: RelayClient;
let atlas: RelayClient;
const quiet = () => undefined;

function client(agentId: string, token: string) {
  return new RelayClient({ url: relay.address, token, identity: { agentId, role: "agent", version: "1.0.0", runtime: "node" } });
}

beforeAll(async () => {
  const t = { hark: addToken(dataDir, "hark"), atlas: addToken(dataDir, "atlas") };
  relay = new FederationRelay({ dataDir, port: 0 });
  await relay.start();
  hark = client("hark", t.hark);
  atlas = client("atlas", t.atlas);
});
afterAll(async () => {
  await relay.stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("fed wake", () => {
  it("runs the handler on a REQUEST and sends its output back as INFORM", async () => {
    await hark.send({ to: "atlas", intent: "task.request", performative: "REQUEST", payload: { text: "ping" } });
    await wake({ client: atlas, self: "atlas", handler: 'grep -q ping && echo "pong from $FED_FROM"', once: true, log: quiet });
    const r = await hark.inbox();
    const env = r.envelopes.at(-1)!.envelope;
    expect(env.performative).toBe("INFORM");
    expect(env.intent).toBe("task.request.result");
    expect((env.payload as { text: string }).text).toBe("pong from hark");
    await hark.ack(r.cursor);
  });

  it("delivers INFORM without replying (loop safety)", async () => {
    await hark.send({ to: "atlas", intent: "status", performative: "INFORM", payload: { text: "fyi" } });
    await wake({ client: atlas, self: "atlas", handler: "echo seen", once: true, log: quiet });
    expect((await hark.inbox()).envelopes).toHaveLength(0);
  });

  it("stops replying once the hop limit is reached", async () => {
    await hark.send({ to: "atlas", intent: "x", performative: "REQUEST", payload: { text: "hi", _hops: 4 } });
    await wake({ client: atlas, self: "atlas", handler: "echo hi", once: true, maxHops: 4, log: quiet });
    expect((await hark.inbox()).envelopes).toHaveLength(0);
  });

  it("reports a failing handler as FAILURE", async () => {
    await hark.send({ to: "atlas", intent: "x", performative: "REQUEST", payload: { text: "boom" } });
    await wake({ client: atlas, self: "atlas", handler: "exit 3", once: true, log: quiet });
    const r = await hark.inbox();
    expect(r.envelopes.at(-1)!.envelope.performative).toBe("FAILURE");
  });
});
