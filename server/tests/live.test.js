"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawn } = require("node:child_process");
const { startServer, client, temp, productRoot } = require("./helpers");

async function table(base) {
    const master = client(base);
    const created = await master.request("/api/tables", { method: "POST", body: { name: "Tünel Masası", masterName: "Ayla" } });
    return { id: created.body.table.id, master };
}

const cookie = (browser) => [...browser.jar].map(([key, value]) => `${key}=${value}`).join("; ");

// Opens the live WebSocket like a browser would and collects its events.
function live(base, browser, id, { origin = base } = {}) {
    const socket = new WebSocket(`${base.replace("http", "ws")}/t/${id}/live?client=${browser.clientId}`, {
        headers: { Cookie: cookie(browser), Origin: origin },
    });
    const events = [];
    const opened = new Promise((resolve) => {
        socket.onopen = () => resolve(true);
        socket.onerror = () => resolve(false);
    });
    socket.onmessage = (message) => events.push(JSON.parse(message.data));
    async function next(name, timeout = 3000) {
        for (const started = Date.now(); Date.now() - started < timeout; await new Promise((r) => setTimeout(r, 20))) {
            const index = events.findIndex((event) => event.event === name);
            if (index >= 0) return events.splice(index, 1)[0].data;
        }
        throw new Error(`no ${name} event`);
    }
    return { socket, opened, next };
}

test("the live channel runs over WebSocket (quick tunnels carry no server-sent events)", async () => {
    const app = await startServer();
    try {
        const { id, master } = await table(app.base);
        const channel = live(app.base, master, id);
        assert.equal(await channel.opened, true);
        assert.equal((await channel.next("hello")).clientId, master.clientId);
        await master.request(`/t/${id}/rpc`, { method: "POST", body: { op: "db.game.ensure", payload: { folder: "Canlı", mode: "real_world" } } });
        await master.request(`/t/${id}/rpc`, {
            method: "POST", body: { op: "db.game.writeBatch", payload: { folder: "Canlı", documents: [{ key: "groups", data: { groups: [{ id: "g" }] } }] } },
        });
        const docs = await channel.next("docs");
        assert.equal(docs.folder, "Canlı");
        assert.equal(docs.origin, master.clientId);
        channel.socket.close();
        assert.equal(await live(app.base, client(app.base), id).opened, false, "no session, no channel");
        assert.equal(await live(app.base, master, id, { origin: "https://evil.example" }).opened, false, "foreign page refused");
    } finally {
        await app.close();
    }
});

test("invite links point at the public tunnel address once it is known", async () => {
    const app = await startServer();
    try {
        const { id, master } = await table(app.base);
        const before = await master.request("/api/server");
        assert.equal(before.body.publicUrl, "");
        assert.ok(Array.isArray(before.body.lanUrls));
        app.server.joa.setPublicUrl("https://joa-test.trycloudflare.com/some/path");
        const info = await master.request(`/t/${id}/rpc`, { method: "POST", body: { op: "mp.table.info" } });
        assert.equal(info.body.publicUrl, "https://joa-test.trycloudflare.com/");
        const page = await master.request(`/t/${id}/`, { raw: true });
        assert.match(page.headers.get("content-security-policy"), /wss:\/\/joa-test\.trycloudflare\.com/);
    } finally {
        await app.close();
    }
});

test("Masayı Aç launcher starts the table, opens the tunnel and publishes its address", async () => {
    const dataRoot = temp("host");
    const host = spawn(process.execPath, [path.join(productRoot, "server", "host.js"), "--port", "0", "--data", dataRoot, "--no-browser", "--no-install"], {
        env: { ...process.env, JOA_CLOUDFLARED: path.join(__dirname, "fixtures", "fake-cloudflared.cjs") },
        stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    host.stdout.on("data", (chunk) => (output += chunk));
    host.stderr.on("data", (chunk) => (output += chunk));
    try {
        for (const started = Date.now(); !/İnternet adresi: https:\/\/joa-test-tunnel/.test(output); await new Promise((r) => setTimeout(r, 50)))
            if (Date.now() - started > 15000) throw new Error(`launcher output:\n${output}`);
        const port = /http:\/\/localhost:(\d+)\//.exec(output)[1];
        const server = await (await fetch(`http://127.0.0.1:${port}/api/server`)).json();
        assert.equal(server.publicUrl, "https://joa-test-tunnel.trycloudflare.com/");
        assert.equal(server.canCreate, true);
    } finally {
        host.kill();
        await new Promise((resolve) => (host.exitCode === null ? host.once("exit", resolve) : resolve()));
        fs.rmSync(dataRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
});
