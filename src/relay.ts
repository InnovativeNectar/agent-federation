import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { federationEnvelopeSchema, type FederationEnvelope } from "./types.js";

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

export const MAX_ENVELOPE_BYTES = 64 * 1024;
export const MAX_WAIT_SECONDS = 30;

export interface RelayOptions {
  dataDir: string;
  host?: string;
  port?: number;
}

interface StoredEnvelope {
  seq: number;
  recipient: string; // agentId or "BROADCAST"
  sender: string;
  envelope: FederationEnvelope;
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

/** Create a new token for agentId, store its hash, return the plaintext once. */
export function addToken(dataDir: string, agentId: string): string {
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(dataDir, "tokens.json");
  const tokens: Record<string, string> = fs.existsSync(file)
    ? (JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, string>)
    : {};
  for (const [h, id] of Object.entries(tokens)) if (id === agentId) delete tokens[h];
  const token = `fed_${crypto.randomBytes(24).toString("base64url")}`;
  tokens[hashToken(token)] = agentId;
  fs.writeFileSync(file, JSON.stringify(tokens, null, 2), { mode: 0o600 });
  return token;
}

export class FederationRelay {
  private server: http.Server | null = null;
  private log: StoredEnvelope[] = [];
  private seq = 0;
  private cursors: Record<string, number> = {};
  private seenIds = new Set<string>();
  private tokens: Record<string, string> = {};
  private events = new EventEmitter();
  private readonly dataDir: string;
  private readonly host: string;
  private port: number;

  constructor(opts: RelayOptions) {
    this.dataDir = opts.dataDir;
    this.host = opts.host ?? "127.0.0.1";
    this.port = opts.port ?? 7390;
    this.events.setMaxListeners(1000);
  }

  get address(): string {
    return `http://${this.host}:${this.port}`;
  }

  private file(name: string) {
    return path.join(this.dataDir, name);
  }

  private load() {
    fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    if (fs.existsSync(this.file("tokens.json"))) {
      this.tokens = JSON.parse(fs.readFileSync(this.file("tokens.json"), "utf8")) as Record<string, string>;
    }
    if (fs.existsSync(this.file("cursors.json"))) {
      this.cursors = JSON.parse(fs.readFileSync(this.file("cursors.json"), "utf8")) as Record<string, number>;
    }
    if (fs.existsSync(this.file("log.jsonl"))) {
      for (const line of fs.readFileSync(this.file("log.jsonl"), "utf8").split("\n")) {
        if (!line.trim()) continue;
        try {
          const row = JSON.parse(line) as StoredEnvelope;
          this.log.push(row);
          this.seenIds.add(row.envelope.id);
          this.seq = Math.max(this.seq, row.seq);
        } catch {
          // skip a torn last line after a crash
        }
      }
    }
  }

  /** Reload tokens.json (e.g. after `fed token add`) without a restart. */
  reloadTokens() {
    if (fs.existsSync(this.file("tokens.json"))) {
      this.tokens = JSON.parse(fs.readFileSync(this.file("tokens.json"), "utf8")) as Record<string, string>;
    }
  }

  start(): Promise<void> {
    this.load();
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        this.route(req, res).catch((err: unknown) => {
          this.json(res, 500, { error: { code: "internal", message: String(err) } });
        });
      });
      this.server.on("error", reject);
      this.server.listen(this.port, this.host, () => {
        const addr = this.server!.address();
        if (addr && typeof addr === "object") this.port = addr.port;
        resolve();
      });
    });
  }

  stop(): Promise<void> {
    this.events.emit("wake");
    return new Promise((resolve) => {
      if (!this.server) return resolve();
      this.server.closeAllConnections?.();
      this.server.close(() => resolve());
    });
  }

  private json(res: http.ServerResponse, status: number, body: unknown) {
    if (res.headersSent) return;
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  }

  private auth(req: http.IncomingMessage): string | null {
    const h = req.headers.authorization ?? "";
    const m = /^Bearer\s+(\S+)$/.exec(h);
    if (!m) return null;
    return this.tokens[hashToken(m[1]!)] ?? null;
  }

  private readBody(req: http.IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => {
        size += c.length;
        if (size > MAX_ENVELOPE_BYTES) {
          reject(new Error("too-large"));
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      req.on("error", reject);
    });
  }

  private pending(agentId: string, after: number): StoredEnvelope[] {
    return this.log.filter(
      (r) => r.seq > after && r.sender !== agentId && (r.recipient === agentId || r.recipient === "BROADCAST"),
    );
  }

  private async route(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = new URL(req.url ?? "/", "http://relay");
    if (req.method === "GET" && url.pathname === "/v1/health") {
      return this.json(res, 200, { ok: true, agents: new Set(Object.values(this.tokens)).size });
    }

    const agentId = this.auth(req);
    if (!agentId) return this.json(res, 401, { error: { code: "unauthorized", message: "missing or unknown bearer token" } });

    if (req.method === "POST" && url.pathname === "/v1/envelopes") {
      let raw: string;
      try {
        raw = await this.readBody(req);
      } catch {
        return this.json(res, 413, { error: { code: "too-large", message: `envelope over ${MAX_ENVELOPE_BYTES} bytes` } });
      }
      let envelope: FederationEnvelope;
      try {
        envelope = federationEnvelopeSchema.parse(JSON.parse(raw)) as FederationEnvelope;
      } catch (err) {
        return this.json(res, 400, { error: { code: "invalid", message: String(err) } });
      }
      if (envelope.sender.agentId !== agentId) {
        return this.json(res, 403, {
          error: { code: "sender-mismatch", message: `token belongs to '${agentId}', envelope says '${envelope.sender.agentId}'` },
        });
      }
      if (this.seenIds.has(envelope.id)) {
        const existing = this.log.find((r) => r.envelope.id === envelope.id);
        return this.json(res, 200, { seq: existing?.seq, duplicate: true });
      }
      const recipient = envelope.recipient === "BROADCAST" ? "BROADCAST" : envelope.recipient.agentId;
      const row: StoredEnvelope = { seq: ++this.seq, recipient, sender: agentId, envelope };
      fs.appendFileSync(this.file("log.jsonl"), JSON.stringify(row) + "\n", { mode: 0o600 });
      this.log.push(row);
      this.seenIds.add(envelope.id);
      this.events.emit("wake");
      return this.json(res, 200, { seq: row.seq });
    }

    if (req.method === "GET" && url.pathname === "/v1/inbox") {
      const afterParam = url.searchParams.get("after");
      const after = afterParam !== null ? Number(afterParam) : (this.cursors[agentId] ?? 0);
      const wait = Math.min(Number(url.searchParams.get("wait") ?? 0) || 0, MAX_WAIT_SECONDS);
      let rows = this.pending(agentId, after);
      if (rows.length === 0 && wait > 0) {
        await new Promise<void>((resolve) => {
          const done = () => {
            clearTimeout(timer);
            this.events.off("wake", done);
            req.off("close", done);
            resolve();
          };
          const timer = setTimeout(done, wait * 1000);
          this.events.on("wake", done);
          req.on("close", done);
        });
        rows = this.pending(agentId, after);
      }
      return this.json(res, 200, {
        cursor: rows.length ? rows[rows.length - 1]!.seq : after,
        envelopes: rows.map((r) => ({ seq: r.seq, envelope: r.envelope })),
      });
    }

    if (req.method === "POST" && url.pathname === "/v1/ack") {
      let body: { seq?: unknown };
      try {
        body = JSON.parse(await this.readBody(req)) as { seq?: unknown };
      } catch {
        return this.json(res, 400, { error: { code: "invalid", message: "expected {seq:number}" } });
      }
      if (typeof body.seq !== "number" || !Number.isInteger(body.seq) || body.seq < 0) {
        return this.json(res, 400, { error: { code: "invalid", message: "expected {seq:number}" } });
      }
      this.cursors[agentId] = Math.max(this.cursors[agentId] ?? 0, Math.min(body.seq, this.seq));
      fs.writeFileSync(this.file("cursors.json"), JSON.stringify(this.cursors), { mode: 0o600 });
      return this.json(res, 200, { cursor: this.cursors[agentId] });
    }

    return this.json(res, 404, { error: { code: "not-found", message: `${req.method} ${url.pathname}` } });
  }
}
