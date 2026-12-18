#!/usr/bin/env node
/**
 * Minimal stdio MCP server exposing the relay to any MCP host (OpenCode,
 * Claude Code, Ruflo). Newline-delimited JSON-RPC 2.0, no SDK dependency.
 * Config comes from FED_URL / FED_TOKEN / FED_AGENT / FED_ROLE.
 *
 * opencode.json:
 *   "mcp": { "federation": { "type": "local",
 *     "command": ["node", "/root/projects/agent-federation/dist/mcp.js"],
 *     "environment": { "FED_AGENT": "opencode", "FED_TOKEN": "{env:FED_TOKEN}" } } }
 */
import readline from "node:readline";
import { relayClientFromEnv } from "./relayClient.js";
import { performativeSchema } from "./types.js";
const TOOLS = [
    {
        name: "federation_send",
        description: "Send a FIPA-ACL envelope to another federated agent (e.g. 'hark', 'opencode', 'atlas') or BROADCAST. Keep payload small (<4 KB); point to files, PRs or URLs instead of pasting them.",
        inputSchema: {
            type: "object",
            properties: {
                to: { type: "string" },
                intent: { type: "string", description: "dotted verb, e.g. task.request, task.result, question.ask" },
                performative: { type: "string", enum: performativeSchema.options },
                payload: { type: "object" },
                correlationId: { type: "string" },
                causationId: { type: "string" },
            },
            required: ["to", "intent"],
        },
    },
    {
        name: "federation_inbox",
        description: "Read envelopes addressed to this agent (or BROADCAST) since the last ack. waitSeconds (max 30) long-polls. Set ack=true once you have handled them.",
        inputSchema: {
            type: "object",
            properties: { waitSeconds: { type: "number" }, ack: { type: "boolean" }, after: { type: "number" } },
        },
    },
    {
        name: "federation_health",
        description: "Check the relay is reachable and list registered agents.",
        inputSchema: { type: "object", properties: {} },
    },
];
async function callTool(name, args) {
    const client = relayClientFromEnv();
    if (name === "federation_health")
        return client.health();
    if (name === "federation_send") {
        return client.send({
            to: String(args.to),
            intent: String(args.intent),
            performative: performativeSchema.parse(args.performative ?? "REQUEST"),
            payload: args.payload ?? {},
            correlationId: args.correlationId,
            causationId: args.causationId,
        });
    }
    if (name === "federation_inbox") {
        const r = await client.inbox({
            waitSeconds: typeof args.waitSeconds === "number" ? args.waitSeconds : 0,
            after: typeof args.after === "number" ? args.after : undefined,
        });
        if (args.ack === true && r.envelopes.length)
            await client.ack(r.cursor);
        return r;
    }
    throw new Error(`unknown tool ${name}`);
}
function write(msg) {
    process.stdout.write(JSON.stringify(msg) + "\n");
}
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
    if (!line.trim())
        return;
    let req;
    try {
        req = JSON.parse(line);
    }
    catch {
        return write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
    }
    const { id, method, params } = req;
    if (id === undefined)
        return; // notification
    void (async () => {
        try {
            if (method === "initialize") {
                return write({
                    jsonrpc: "2.0",
                    id,
                    result: {
                        protocolVersion: params?.protocolVersion ?? "2025-06-18",
                        capabilities: { tools: {} },
                        serverInfo: { name: "agent-federation", version: "0.2.0" },
                    },
                });
            }
            if (method === "ping")
                return write({ jsonrpc: "2.0", id, result: {} });
            if (method === "tools/list")
                return write({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
            if (method === "tools/call") {
                try {
                    const out = await callTool(String(params?.name), params?.arguments ?? {});
                    return write({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(out) }] } });
                }
                catch (err) {
                    return write({
                        jsonrpc: "2.0",
                        id,
                        result: { isError: true, content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }] },
                    });
                }
            }
            write({ jsonrpc: "2.0", id, error: { code: -32601, message: `method not found: ${method}` } });
        }
        catch (err) {
            write({ jsonrpc: "2.0", id, error: { code: -32603, message: String(err) } });
        }
    })();
});
