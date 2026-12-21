import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FederationRelay, addToken } from "../src/relay.js";
import { RelayClient } from "../src/relayClient.js";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "fed-relay-"));
let relay: FederationRelay;
let hark: RelayClient;
let opencode: RelayClient;
let tokens: Record<string, string>;

function client(agentId: string, token: string) {
  return new RelayClient({ url: relay.address, token, identity: { agentId, role: "agent", version: "1.0.0", runtime: "node" } });
}

beforeAll(async () => {
  tokens = { hark: addToken(dataDir, "hark"), opencode: addToken(dataDir, "opencode"), atlas: addToken(dataDir, "atlas") };
  relay = new FederationRelay({ dataDir, port: 0 });
  await relay.start();
  hark = client("hark", tokens.hark!);
  opencode = client("opencode", tokens.opencode!);
});

afterAll(async () => {
  await relay.stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("FederationRelay", () => {
  it("stores only token hashes", () => {
    const raw = fs.readFileSync(path.join(dataDir, "tokens.json"), "utf8");
    expect(raw).not.toContain(tokens.hark);
  });

  it("refuses requests without a valid token", async () => {
    const bad = client("hark", "fed_nope");
    await expect(bad.inbox()).rejects.toThrow(/401/);
  });

  it("refuses a sender that does not match the token", async () => {
    const spoof = client("hark", tokens.opencode!);
    await expect(spoof.send({ to: "atlas", intent: "x", performative: "INFORM" })).rejects.toThrow(/403/);
  });

  it("delivers a request and a correlated reply", async () => {
    const sent = await hark.send({ to: "opencode", intent: "task.request", performative: "REQUEST", payload: { issue: 6 } });
    const box = await opencode.inbox();
    const got = box.envelopes.find((e) => e.envelope.id === sent.id);
    expect(got?.envelope.payload).toEqual({ issue: 6 });
    await opencode.reply(got!.envelope, { intent: "task.result", performative: "INFORM", status: "SUCCESS", payload: { pr: 7 } });
    await opencode.ack(box.cursor);
    const hb = await hark.inbox();
    const reply = hb.envelopes.at(-1)!.envelope;
    expect(reply.correlationId).toBe(got!.envelope.correlationId);
    expect(reply.causationId).toBe(sent.id);
    // after ack, opencode's inbox is empty by default
    expect((await opencode.inbox()).envelopes).toHaveLength(0);
  });

  it("does not show an agent its own messages, and fans out BROADCAST", async () => {
    await hark.send({ to: "BROADCAST", intent: "status", performative: "INFORM" });
    const mine = await hark.inbox({ after: 0 });
    expect(mine.envelopes.every((e) => e.envelope.sender.agentId !== "hark")).toBe(true);
    const theirs = await opencode.inbox();
    expect(theirs.envelopes.some((e) => e.envelope.intent === "status")).toBe(true);
  });

  it("long-polls until a message arrives", async () => {
    const atlas = client("atlas", tokens.atlas!);
    await atlas.ack((await atlas.inbox()).cursor);
    const t0 = Date.now();
    const waiting = atlas.inbox({ waitSeconds: 5 });
    setTimeout(() => void hark.send({ to: "atlas", intent: "ping", performative: "QUERY" }), 200);
    const r = await waiting;
    expect(r.envelopes.some((e) => e.envelope.intent === "ping")).toBe(true);
    expect(Date.now() - t0).toBeLessThan(4000);
  });

  it("is idempotent on envelope id and survives a restart", async () => {
    const env = hark.envelope({ to: "opencode", intent: "dup", performative: "INFORM" });
    const post = (e: unknown) =>
      fetch(`${relay.address}/v1/envelopes`, {
        method: "POST",
        headers: { authorization: `Bearer ${tokens.hark}`, "content-type": "application/json" },
        body: JSON.stringify(e),
      }).then((r) => r.json() as Promise<{ seq: number; duplicate?: boolean }>);
    const a = await post(env);
    const b = await post(env);
    expect(b.duplicate).toBe(true);
    expect(b.seq).toBe(a.seq);

    await relay.stop();
    relay = new FederationRelay({ dataDir, port: 0 });
    await relay.start();
    opencode = client("opencode", tokens.opencode!);
    const after = await opencode.inbox();
    expect(after.envelopes.filter((e) => e.envelope.intent === "dup")).toHaveLength(1);
  });

  it("rejects oversize envelopes", async () => {
    await expect(
      hark.send({ to: "opencode", intent: "big", performative: "INFORM", payload: { blob: "x".repeat(70_000) } }),
    ).rejects.toThrow(/413|fetch failed|other side closed/);
  });
});

describe("relayClientFromEnv", () => {
  it("falls back to a fed.env file when FED_TOKEN is empty", async () => {
    const { relayClientFromEnv, readFedEnvFile } = await import("../src/relayClient.js");
    const f = path.join(dataDir, "..", `fed-${Date.now()}.env`);
    fs.writeFileSync(f, "export FED_URL=http://127.0.0.1:1\nexport FED_AGENT=opencode\nexport FED_TOKEN=fed_abc\n");
    expect(readFedEnvFile(f).FED_TOKEN).toBe("fed_abc");
    expect(() => relayClientFromEnv({ FED_ENV_FILE: f, FED_TOKEN: "" })).not.toThrow();
    expect(() => relayClientFromEnv({ FED_ENV_FILE: f + ".missing" })).toThrow(/FED_TOKEN/);
    fs.rmSync(f);
  });
});
