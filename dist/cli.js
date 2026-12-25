#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FederationRelay, addToken } from "./relay.js";
import { relayClientFromEnv } from "./relayClient.js";
import { performativeSchema } from "./types.js";
import { wake } from "./wake.js";
const USAGE = `fed - agent federation relay CLI

  fed relay [--port 7390] [--host 127.0.0.1] [--data ~/.federation/relay]
  fed token add <agentId> [--data dir]      prints a new token once
  fed health
  fed send --to <agentId|BROADCAST> --intent <x> [--performative REQUEST]
           [--payload '<json>' | --payload-file f | (stdin)] [--correlation id] [--causation id]
  fed inbox [--wait 25] [--after N] [--ack]
  fed ack <seq>
  fed wake --exec '<handler cmd>' [--timeout 600] [--max-hops 4] [--once]
           long-poll the inbox and run the handler for each message (message on stdin,
           reply on stdout); REQUEST/QUERY/PROPOSE get the output sent back as INFORM

Env: FED_URL (default http://127.0.0.1:7390), FED_TOKEN, FED_AGENT, FED_ROLE`;
function flag(args, name) {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
}
const has = (args, name) => args.includes(`--${name}`);
const defaultData = path.join(os.homedir(), ".federation", "relay");
async function readStdin() {
    if (process.stdin.isTTY)
        return "";
    const chunks = [];
    for await (const c of process.stdin)
        chunks.push(c);
    return Buffer.concat(chunks).toString("utf8");
}
async function main() {
    const [cmd, ...args] = process.argv.slice(2);
    switch (cmd) {
        case "relay": {
            const relay = new FederationRelay({
                dataDir: flag(args, "data") ?? defaultData,
                host: flag(args, "host") ?? "127.0.0.1",
                port: Number(flag(args, "port") ?? 7390),
            });
            await relay.start();
            process.on("SIGHUP", () => relay.reloadTokens());
            const stop = () => void relay.stop().then(() => process.exit(0));
            process.on("SIGINT", stop);
            process.on("SIGTERM", stop);
            console.log(`[fed] relay listening on ${relay.address}`);
            return;
        }
        case "token": {
            if (args[0] !== "add" || !args[1])
                throw new Error("usage: fed token add <agentId>");
            const token = addToken(flag(args, "data") ?? defaultData, args[1]);
            console.log(token);
            console.error(`[fed] token for '${args[1]}' created; send SIGHUP to the relay (or restart it) to load it.`);
            return;
        }
        case "health": {
            console.log(JSON.stringify(await relayClientFromEnv().health()));
            return;
        }
        case "send": {
            const to = flag(args, "to");
            const intent = flag(args, "intent");
            if (!to || !intent)
                throw new Error("send needs --to and --intent");
            const file = flag(args, "payload-file");
            const rawPayload = flag(args, "payload") ?? (file ? fs.readFileSync(file, "utf8") : await readStdin());
            let payload = {};
            if (rawPayload.trim()) {
                try {
                    payload = JSON.parse(rawPayload);
                }
                catch {
                    payload = { text: rawPayload };
                }
            }
            const r = await relayClientFromEnv().send({
                to,
                intent,
                performative: performativeSchema.parse(flag(args, "performative") ?? "REQUEST"),
                payload,
                correlationId: flag(args, "correlation"),
                causationId: flag(args, "causation"),
            });
            console.log(JSON.stringify(r));
            return;
        }
        case "inbox": {
            const client = relayClientFromEnv();
            const afterRaw = flag(args, "after");
            const r = await client.inbox({
                after: afterRaw !== undefined ? Number(afterRaw) : undefined,
                waitSeconds: Number(flag(args, "wait") ?? 0),
            });
            console.log(JSON.stringify(r, null, 2));
            if (has(args, "ack") && r.envelopes.length)
                await client.ack(r.cursor);
            return;
        }
        case "ack": {
            console.log(JSON.stringify(await relayClientFromEnv().ack(Number(args[0]))));
            return;
        }
        case "wake": {
            const handler = flag(args, "exec");
            if (!handler)
                throw new Error("wake needs --exec '<handler command>'");
            const client = relayClientFromEnv();
            await wake({
                client,
                self: process.env.FED_AGENT,
                handler,
                timeoutSeconds: Number(flag(args, "timeout") ?? 600),
                maxHops: Number(flag(args, "max-hops") ?? 4),
                once: has(args, "once"),
            });
            return;
        }
        default:
            console.log(USAGE);
            if (cmd && cmd !== "help" && cmd !== "--help")
                process.exitCode = 1;
    }
}
main().catch((err) => {
    console.error(`[fed] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
});
