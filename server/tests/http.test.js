"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const { startServer, client, openEvents } = require("./helpers");

async function table(base) {
    const master = client(base);
    const created = await master.request("/api/tables", { method: "POST", body: { name: "Deneme Masası", masterName: "Ayla", masterPassword: "ayla-1" } });
    assert.equal(created.status, 200);
    const { id, invite } = created.body.table;
    const player = client(base);
    const remote = { "X-Forwarded-For": "8.8.8.8" };
    assert.equal((await player.request(`/api/tables/${id}?davet=wrong`, { headers: remote })).status, 404);
    assert.equal((await player.request(`/api/tables/${id}?davet=${invite}`, { headers: remote })).body.table.name, "Deneme Masası");
    const joined = await player.request(`/api/tables/${id}/join`, { method: "POST", body: { invite, name: "Deniz", password: "deniz-1" } });
    assert.equal(joined.body.player.role, "player");
    assert.equal(joined.body.created, true);
    return { id, invite, master, player };
}

const rpc = (browser, id, op, payload) => browser.request(`/t/${id}/rpc`, { method: "POST", body: { op, payload } });

test("tables: invite-only join, sessions, roles, and request hardening", async () => {
    const app = await startServer();
    try {
        const { id, master, player } = await table(app.base);
        const stranger = client(app.base);
        assert.equal((await rpc(stranger, id, "db.registry.read")).status, 401);
        const page = await stranger.request(`/t/${id}/`, { raw: true });
        assert.equal(page.status, 302);
        assert.equal((await player.request(`/t/${id}/rpc`, { method: "POST", body: { op: "db.registry.read" }, headers: { "X-JOA": "" } })).status, 403);
        assert.equal((await rpc(player, id, "db.game.delete", { folder: "X" })).body.error, "master_only");
        assert.equal((await rpc(master, id, "mp.table.info")).body.table.invite.length > 10, true);
        assert.equal((await rpc(player, id, "mp.table.info")).body.table.invite, undefined);
        const remote = await stranger.request("/api/tables", { method: "POST", body: { name: "x" }, headers: { "X-Forwarded-For": "8.8.8.8" } });
        assert.equal(remote.body.error, "admin_key_required");
        // fetch() cannot forge Host; a DNS-rebinding page would arrive with its own host name.
        const rebound = await new Promise((resolve, reject) => {
            const request = require("node:http").request(`${app.base}/api/tables`, {
                method: "POST", headers: { Host: "evil.example:8080", "X-JOA": "1", "Content-Type": "application/json" },
            }, (response) => {
                let text = "";
                response.on("data", (chunk) => (text += chunk)).on("end", () => resolve(JSON.parse(text)));
            });
            request.on("error", reject);
            request.end(JSON.stringify({ name: "x" }));
        });
        assert.equal(rebound.error, "admin_key_required");
        const keyed = await stranger.request("/api/tables", { method: "POST", body: { name: "x", adminKey: app.config.adminKey }, headers: { "X-Forwarded-For": "8.8.8.8" } });
        assert.equal(keyed.status, 200);
    } finally {
        await app.close();
    }
});

test("a save by one player reaches the other player as a live event; chat and dice are shared", async () => {
    const app = await startServer();
    try {
        const { id, master, player } = await table(app.base);
        const events = await openEvents(app.base, player, id);
        const masterEvents = await openEvents(app.base, master, id);
        await events.next((e) => e.event === "hello");
        assert.ok((await rpc(master, id, "db.game.ensure", { folder: "Ortak", mode: "real_world" })).body.ok);
        const saved = await rpc(master, id, "db.game.writeBatch", {
            folder: "Ortak", documents: [{ key: "characters", data: { characters: [{ id: "c1", name: "Kahraman" }] } }], metadata: {},
        });
        assert.ok(saved.body.ok, JSON.stringify(saved.body));
        const docs = await events.next((e) => e.event === "docs");
        assert.equal(docs.data.folder, "Ortak");
        assert.ok(docs.data.changes.some((change) => change.key === "characters" && change.rev === saved.body.revs.characters));
        assert.equal(docs.data.origin, master.clientId);
        const read = await rpc(player, id, "db.game.read", { folder: "Ortak", key: "characters" });
        assert.equal(read.body.data.characters[0].name, "Kahraman");
        assert.ok((await rpc(player, id, "mp.chat.send", { text: "/zar 2d6+1" })).body.ok);
        const roll = await masterEvents.next((e) => e.event === "chat");
        assert.equal(roll.data.name, "Deniz");
        assert.ok(roll.data.dice.total >= 3 && roll.data.dice.total <= 13);
        assert.equal((await rpc(player, id, "mp.chat.send", { text: "/zar 0d0" })).body.error, "invalid_dice");
        await rpc(player, id, "mp.presence", { folder: "Ortak", adventure: "Ortak", surface: "tavern" });
        const presence = await masterEvents.next((e) => e.event === "presence" && e.data.some((p) => p.surface === "tavern"));
        assert.equal(presence.data.find((p) => p.surface === "tavern").name, "Deniz");
        await events.close();
        await masterEvents.close();
    } finally {
        await app.close();
    }
});

test("bundle, product assets and table media are served only to members; databases never", async () => {
    const app = await startServer();
    try {
        const { id, master } = await table(app.base);
        const bundle = await (await master.request(`/t/${id}/bundle`, { raw: true })).json();
        assert.ok(bundle.files["Alekrythae.alek"].includes("embeddedManifest"));
        assert.ok(bundle.files["Alekrythae.App/legacy/legacy-app.js"].length > 100000);
        assert.equal((await master.request(`/t/${id}/fs/Assets/Bluemoon.png`, { raw: true })).status, 200);
        assert.equal((await client(app.base).request(`/t/${id}/fs/Assets/Bluemoon.png`, { raw: true })).status, 401);
        await rpc(master, id, "db.game.ensure", { folder: "Medya", mode: "real_world" });
        assert.equal((await master.request(`/t/${id}/fs/Games/Medya/game.db`, { raw: true })).status, 404);
        const up = await master.request(`/t/${id}/upload?path=${encodeURIComponent("Games/Medya/Media/a.png")}`, { method: "POST", body: Buffer.from([137, 80, 78, 71]) });
        assert.ok(up.body.ok);
        const range = await master.request(`/t/${id}/fs/Games/Medya/Media/a.png`, { raw: true, headers: { Range: "bytes=1-2" } });
        assert.equal(range.status, 206);
        assert.deepEqual([...new Uint8Array(await range.arrayBuffer())], [80, 78]);
    } finally {
        await app.close();
    }
});

test(".alekdata export re-imports as a separate copy with its own media paths", async () => {
    const app = await startServer();
    try {
        const { id, master, player } = await table(app.base);
        const reg = await rpc(master, id, "db.registry.read");
        const adventure = { id: "adv1", name: "Mavi Yol", folder: "Mavi Yol", cover: "Games/Mavi Yol/Media/Adventure/c.png", mode: "real_world" };
        await rpc(master, id, "db.game.ensure", { folder: "Mavi Yol", mode: "real_world" });
        await rpc(master, id, "db.registry.write", { baseRev: reg.body.rev, data: { activeId: "adv1", adventures: [adventure] } });
        await rpc(master, id, "db.game.writeBatch", { folder: "Mavi Yol", documents: [{ key: "characters", data: { characters: [{ id: "c", avatar: "Games/Mavi Yol/Media/Characters/x.png" }] } }] });
        assert.equal((await player.request(`/t/${id}/export`, { raw: true })).status, 403);
        const exported = await master.request(`/t/${id}/export`, { raw: true });
        assert.equal(exported.status, 200);
        assert.equal(exported.headers.get("x-joa-games"), "1");
        const bytes = Buffer.from(await exported.arrayBuffer());
        const imported = await master.request(`/t/${id}/import`, { method: "POST", body: bytes, headers: { "Content-Type": "application/octet-stream" } });
        assert.equal(imported.body.importedAdventures, 1, JSON.stringify(imported.body));
        const after = (await rpc(master, id, "db.registry.read")).body.data.adventures;
        const copy = after.find((item) => item.id !== "adv1");
        assert.equal(copy.name, "Mavi Yol · İçe Aktarılan 2");
        assert.equal(copy.cover, `Games/${copy.folder}/Media/Adventure/c.png`);
        const doc = await rpc(master, id, "db.game.read", { folder: copy.folder, key: "characters" });
        assert.equal(doc.body.data.characters[0].avatar, `Games/${copy.folder}/Media/Characters/x.png`);
        const broken = await master.request(`/t/${id}/import`, { method: "POST", body: bytes.subarray(0, 200), headers: { "Content-Type": "application/octet-stream" } });
        assert.equal(broken.body.ok, false);
    } finally {
        await app.close();
    }
});

test("idle saves create no revision; each player keeps their own story view state", async () => {
    const app = await startServer();
    try {
        const { id, master, player } = await table(app.base);
        await rpc(master, id, "db.game.ensure", { folder: "Görünüm", mode: "real_world" });
        const story = (ui, text) => ({ meta: { updatedAt: new Date().toISOString() }, game: { ui: { view: ui, updatedAt: Date.now() } }, messages: text ? [{ id: "m1", text }] : [] });
        const first = await rpc(master, id, "db.game.writeBatch", { folder: "Görünüm", documents: [{ key: "story", data: story("tavern") }] });
        const rev = first.body.revs.story;
        const idle = await rpc(player, id, "db.game.writeBatch", { folder: "Görünüm", documents: [{ key: "story", baseRev: rev, data: story("inventory") }] });
        assert.equal(idle.body.revs.story, rev);
        assert.deepEqual(idle.body.changed.filter((key) => key === "story"), []);
        assert.deepEqual(Object.keys(idle.body.merged), []);
        const spoken = await rpc(master, id, "db.game.writeBatch", { folder: "Görünüm", documents: [{ key: "story", baseRev: rev, data: story("tavern", "Selam") }] });
        assert.equal(spoken.body.revs.story, rev + 1);
        const mine = await rpc(master, id, "db.game.read", { folder: "Görünüm", key: "story" });
        const theirs = await rpc(player, id, "db.game.read", { folder: "Görünüm", key: "story" });
        assert.equal(mine.body.data.game.ui.view, "tavern");
        assert.equal(theirs.body.data.game.ui.view, "inventory");
        assert.equal(mine.body.data.messages[0].text, "Selam");
    } finally {
        await app.close();
    }
});

test("a live update reads every changed document in one request, each player with their own view", async () => {
    const app = await startServer();
    try {
        const { id, master, player } = await table(app.base);
        await rpc(master, id, "db.game.ensure", { folder: "Toplu", mode: "real_world" });
        const story = { game: { ui: { view: "tavern" } }, messages: [{ id: "m1", text: "Selam" }] };
        const saved = await rpc(master, id, "db.game.writeBatch", {
            folder: "Toplu", documents: [{ key: "story", data: story }, { key: "characters", data: { characters: [{ id: "a", name: "Ada" }] } }],
        });
        const own = { ...story, game: { ui: { view: "inventory" } } };
        await rpc(player, id, "db.game.writeBatch", { folder: "Toplu", documents: [{ key: "story", baseRev: saved.body.revs.story, data: own }] });
        const read = await rpc(player, id, "db.game.readBatch", { folder: "Toplu", keys: ["characters", "story", "mounts"] });
        assert.equal(read.body.ok, true);
        const byKey = Object.fromEntries(read.body.documents.map((doc) => [doc.key, doc]));
        assert.deepEqual(byKey.characters.data.characters, [{ id: "a", name: "Ada" }]);
        assert.equal(byKey.characters.rev, saved.body.revs.characters);
        assert.equal(byKey.story.data.messages[0].text, "Selam");
        assert.equal(byKey.story.data.game.ui.view, "inventory", "each player reads their own view state");
        const mine = await rpc(master, id, "db.game.readBatch", { folder: "Toplu", keys: ["story"] });
        assert.equal(mine.body.documents[0].data.game.ui.view, "tavern");
        assert.deepEqual([byKey.mounts.exists, byKey.mounts.rev], [false, 0]);
        for (const keys of [[], ["../x"], ["joa_committed_documents_v1"], Array.from({ length: 33 }, (_, i) => `k${i}`)])
            assert.equal((await rpc(player, id, "db.game.readBatch", { folder: "Toplu", keys })).body.error, "invalid_document_key");
    } finally {
        await app.close();
    }
});
