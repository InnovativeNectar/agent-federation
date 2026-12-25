import { spawn } from "node:child_process";
const REPLYABLE = new Set(["REQUEST", "QUERY", "PROPOSE"]);
export function expectsReply(env, maxHops) {
    const hops = Number(env.payload?._hops ?? 0);
    return REPLYABLE.has(env.performative) && hops < maxHops;
}
export function renderMessage(env, seq, reply) {
    const p = (env.payload ?? {});
    const { _hops, text, ...rest } = p;
    const body = typeof text === "string" ? text : "";
    const extra = Object.keys(rest).length ? `\n\nPayload:\n${JSON.stringify(rest, null, 2)}` : "";
    const head = `[Federation message #${seq} from ${env.sender.agentId} (${env.sender.role}) | ` +
        `${env.performative} ${env.intent} | correlation ${env.correlationId}]`;
    const tail = reply
        ? "\n\nYour final answer is sent back to the sender automatically. Keep it short and concrete."
        : "\n\nFor your information; no reply is sent automatically.";
    return `${head}\n${body}${extra}${tail}`;
}
export function runHandler(cmd, input, env, timeoutSeconds) {
    return new Promise((resolve) => {
        const child = spawn("sh", ["-c", cmd], { env: { ...process.env, ...env } });
        let out = "";
        let err = "";
        const timer = setTimeout(() => child.kill("SIGTERM"), timeoutSeconds * 1000);
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (err += d));
        child.on("close", (code) => {
            clearTimeout(timer);
            resolve({ code, out: stripAnsi(out).trim(), err: stripAnsi(err).trim() });
        });
        child.stdin.on("error", () => undefined);
        child.stdin.end(input);
    });
}
const stripAnsi = (s) => s.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "");
export async function wake(o) {
    const log = o.log ?? ((l) => console.log(`[fed-wake ${new Date().toISOString()}] ${l}`));
    const maxHops = o.maxHops ?? 4;
    const timeout = o.timeoutSeconds ?? 600;
    log(`watching inbox for '${o.self}'`);
    for (;;) {
        let r;
        try {
            r = await o.client.inbox({ waitSeconds: o.once ? 0 : (o.waitSeconds ?? 25) });
        }
        catch (e) {
            log(`inbox error: ${e.message}; retrying in 10s`);
            if (o.once)
                return;
            await new Promise((res) => setTimeout(res, 10_000));
            continue;
        }
        for (const { seq, envelope: env } of r.envelopes) {
            if (env.sender.agentId === o.self || env.performative === "HEARTBEAT") {
                await o.client.ack(seq);
                continue;
            }
            const reply = expectsReply(env, maxHops);
            log(`#${seq} ${env.performative} ${env.intent} from ${env.sender.agentId}; waking handler`);
            const res = await runHandler(o.handler, renderMessage(env, seq, reply), {
                FED_FROM: env.sender.agentId,
                FED_INTENT: env.intent,
                FED_SEQ: String(seq),
                FED_PERFORMATIVE: env.performative,
                FED_CORRELATION: env.correlationId,
                FED_EXPECTS_REPLY: reply ? "1" : "0",
            }, timeout);
            const hops = Number(env.payload?._hops ?? 0) + 1;
            if (reply) {
                const ok = res.code === 0 && res.out.length > 0;
                await o.client.reply(env, {
                    performative: ok ? "INFORM" : "FAILURE",
                    intent: `${env.intent}.result`,
                    status: ok ? "SUCCESS" : "FAILURE",
                    payload: ok
                        ? { text: res.out.slice(-16_000), _hops: hops }
                        : { text: `handler failed (exit ${res.code})`, error: res.err.slice(-2_000), _hops: hops },
                });
                log(`#${seq} replied ${ok ? "INFORM" : "FAILURE"} to ${env.sender.agentId}`);
            }
            else {
                log(`#${seq} delivered (no auto-reply), exit ${res.code}`);
            }
            await o.client.ack(seq);
        }
        if (o.once && r.envelopes.length === 0)
            return;
    }
}
