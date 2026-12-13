"use strict";
// Synthetic, isolated server instances for tests. No user saves are ever touched.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.removeAllListeners("warning");
process.on("warning", (warning) => {
    if (warning.name !== "ExperimentalWarning") console.warn(warning);
});

const productRoot = path.resolve(__dirname, "..", "..");
const temp = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), `joa-${prefix}-`));

async function startServer() {
    const { loadConfig } = require("../config");
    const { createServer } = require("../http/app");
    const dataRoot = temp("server");
    const config = loadConfig(["--data", dataRoot, "--port", "0", "--product", productRoot], {});
    const server = createServer(config);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    return {
        base,
        server,
        config,
        async close() {
            server.joa.hub.close();
            server.closeAllConnections?.();
            await new Promise((resolve) => server.close(resolve));
            fs.rmSync(dataRoot, { recursive: true, force: true });
        },
    };
}

// A tiny cookie jar per simulated browser.
function client(base) {
    const jar = new Map();
    const clientId = `test-${Math.random().toString(36).slice(2, 12)}`;
    async function request(pathname, { method = "GET", body, headers = {}, raw = false } = {}) {
        const response = await fetch(base + pathname, {
            method,
            headers: {
                ...(body !== undefined && !Buffer.isBuffer(body) ? { "Content-Type": "application/json" } : {}),
                ...(method === "POST" ? { "X-JOA": "1" } : {}),
                "X-JOA-Client": clientId,
                Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
                ...headers,
            },
            body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body),
            redirect: "manual",
        });
        for (const cookie of response.headers.getSetCookie?.() || []) {
            const [pair] = cookie.split(";");
            const index = pair.indexOf("=");
            jar.set(pair.slice(0, index), pair.slice(index + 1));
        }
        if (raw) return response;
        return { status: response.status, body: await response.json().catch(() => null) };
    }
    return { request, clientId, jar };
}

// Reads server-sent events until `predicate` matches one, or times out.
async function openEvents(base, browser, tableId) {
    const controller = new AbortController();
    const response = await fetch(`${base}/t/${tableId}/events?client=${browser.clientId}`, {
        headers: { Cookie: [...browser.jar].map(([k, v]) => `${k}=${v}`).join("; ") },
        signal: controller.signal,
    });
    const reader = response.body.getReader();
    const events = [];
    let buffer = "";
    const pump = (async () => {
        try {
            for (;;) {
                const { value, done } = await reader.read();
                if (done) break;
                buffer += Buffer.from(value).toString("utf8");
                let index;
                while ((index = buffer.indexOf("\n\n")) >= 0) {
                    const block = buffer.slice(0, index);
                    buffer = buffer.slice(index + 2);
                    const event = /^event: (.+)$/m.exec(block)?.[1];
                    const data = /^data: (.+)$/m.exec(block)?.[1];
                    if (event && data) events.push({ event, data: JSON.parse(data) });
                }
            }
        } catch (_) {
            /* aborted */
        }
    })();
    async function next(predicate, timeout = 3000) {
        const started = Date.now();
        for (;;) {
            const index = events.findIndex(predicate);
            if (index >= 0) return events.splice(index, 1)[0];
            if (Date.now() - started > timeout) throw new Error("event timeout");
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
    }
    return { next, events, close: () => (controller.abort(), pump) };
}

module.exports = { startServer, client, openEvents, temp, productRoot };
