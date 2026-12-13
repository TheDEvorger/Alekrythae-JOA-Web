"use strict";
// Table accounts (name + personal password), character ownership and player file limits.
const assert = require("node:assert/strict");
const test = require("node:test");
const { startServer, client, openEvents } = require("./helpers");

const REMOTE = { "X-Forwarded-For": "203.0.113.7" };
const rpc = (browser, id, op, payload) => browser.request(`/t/${id}/rpc`, { method: "POST", body: { op, payload } });
const join = (browser, id, body, headers = REMOTE) => browser.request(`/api/tables/${id}/join`, { method: "POST", body, headers });

async function setup(base) {
    const master = client(base);
    const created = await master.request("/api/tables", { method: "POST", body: { name: "Hesap Masası", masterName: "Ayla", masterPassword: "ayla-1" } });
    const { id, invite } = created.body.table;
    const player = client(base);
    const joined = await join(player, id, { invite, name: "Deniz", password: "deniz-1" });
    assert.equal(joined.body.created, true);
    return { id, invite, master, player, playerId: joined.body.player.playerId };
}

test("accounts: the same name and password bring back the same player after a lost cookie", async () => {
    const app = await startServer();
    try {
        const { id, invite, master, playerId } = await setup(app.base);
        const laptop = client(app.base);
        assert.equal((await join(laptop, id, { invite, name: "deniz", password: "yanlış" })).body.error, "invalid_login");
        const back = await join(laptop, id, { invite, name: "deniz", password: "deniz-1" });
        assert.equal(back.body.player.playerId, playerId);
        assert.equal(back.body.created, false);
        assert.equal((await join(client(app.base), id, { name: "Deniz", password: "deniz-1" })).body.error, "invalid_invite");
        assert.equal((await join(client(app.base), id, { invite, name: "Kısa", password: "12" })).body.error, "weak_password");
        // The master signs in from the host machine without the invite.
        const host = client(app.base);
        assert.equal((await join(host, id, { name: "Ayla", password: "ayla-1" }, {})).body.player.role, "master");
        assert.equal((await join(client(app.base), id, { invite, name: "Ayla", password: "x" })).body.error, "invalid_login");
        const roster = await rpc(master, id, "mp.players.roster");
        assert.deepEqual(roster.body.players.map((p) => [p.name, p.needsPassword]), [["Ayla", false], ["Deniz", false]]);
    } finally {
        await app.close();
    }
});

test("accounts: a reset password ends sessions; the next sign-in sets a new one; guessing is limited", async () => {
    const app = await startServer();
    try {
        const { id, invite, master, player, playerId } = await setup(app.base);
        assert.equal((await rpc(player, id, "mp.player.resetPassword", { playerId })).body.error, "master_only");
        assert.ok((await rpc(master, id, "mp.player.resetPassword", { playerId })).body.ok);
        assert.equal((await rpc(player, id, "mp.table.info")).status, 401);
        const again = client(app.base);
        const renewed = await join(again, id, { invite, name: "Deniz", password: "yeni-parola" });
        assert.equal(renewed.body.player.playerId, playerId);
        assert.equal((await rpc(again, id, "mp.table.info")).status, 200);
        const guesser = client(app.base);
        for (let attempt = 0; attempt < 8; attempt++) await join(guesser, id, { invite, name: "Deniz", password: `tahmin-${attempt}` });
        const blocked = await join(guesser, id, { invite, name: "Deniz", password: "yeni-parola" });
        assert.equal(blocked.status, 429);
    } finally {
        await app.close();
    }
});

test("ownership: a player's first character is theirs; the master assigns only unowned ones", async () => {
    const app = await startServer();
    try {
        const { id, master, player, playerId } = await setup(app.base);
        const meta = await rpc(master, id, "mp.table.info");
        const masterId = meta.body.me.playerId;
        assert.equal((await rpc(player, id, "db.game.ensure", { folder: "Yeni", mode: "real_world" })).body.error, "master_only");
        assert.ok((await rpc(master, id, "db.game.ensure", { folder: "Yol", mode: "real_world" })).body.ok);
        await rpc(master, id, "db.game.writeBatch", { folder: "Yol", documents: [{ key: "characters", data: { characters: [{ id: "npc", name: "Bekçi" }] } }] });
        const events = await openEvents(app.base, master, id);
        await events.next((e) => e.event === "hello");
        const created = await rpc(player, id, "db.game.writeBatch", {
            folder: "Yol", documents: [{ key: "characters", baseRev: 1, data: { characters: [{ id: "npc", name: "Hain" }, { id: "pc", name: "Deniz'in" }] } }],
        });
        assert.equal(created.body.claimed, "pc");
        assert.equal(created.body.merged.characters.characters.find((c) => c.id === "npc").name, "Bekçi");
        const owned = await events.next((e) => e.event === "owners");
        assert.deepEqual(owned.data.owners, { pc: playerId });
        const edit = await rpc(master, id, "db.game.writeBatch", {
            folder: "Yol", documents: [{ key: "characters", baseRev: 2, data: { characters: [{ id: "npc", name: "Bekçi" }, { id: "pc", name: "Değişti" }] } }],
        });
        assert.equal(edit.body.merged.characters.characters.find((c) => c.id === "pc").name, "Deniz'in");
        const assign = (who, characterId, to) => rpc(who, id, "mp.characters.assign", { folder: "Yol", characterId, playerId: to });
        assert.equal((await assign(master, "pc", masterId)).body.error, "owned_by_player");
        assert.equal((await assign(player, "npc", playerId)).body.error, "not_owner");
        const given = await rpc(master, id, "db.game.writeBatch", {
            folder: "Yol", documents: [{ key: "characters", baseRev: 2, data: { characters: [{ id: "npc", name: "Bekçi" }, { id: "pc", name: "Deniz'in" },
                { id: "pet", name: "Kurt", containerKey: "character:pc" }] } }],
        });
        assert.ok(given.body.ok);
        assert.equal((await assign(master, "pet", masterId)).body.error, "owned_by_player");
        assert.deepEqual((await assign(master, "npc", masterId)).body.owners, { pc: playerId, npc: masterId });
        assert.deepEqual((await assign(player, "pc", "")).body.owners, { npc: masterId });
        assert.deepEqual((await rpc(player, id, "mp.characters.owners", { folder: "Yol" })).body.owners, { npc: masterId });
        await events.close();
    } finally {
        await app.close();
    }
});

test("files: players add new media and their own settings; shared files stay the master's", async () => {
    const app = await startServer();
    try {
        const { id, master, player } = await setup(app.base);
        await rpc(master, id, "db.game.ensure", { folder: "Medya", mode: "real_world" });
        const write = (who, path) => rpc(who, id, "fs.writeText", { path, content: "x" });
        assert.ok((await write(player, "Games/Medya/Media/Characters/yeni.png")).body.ok);
        assert.equal((await write(player, "Games/Medya/Media/Characters/yeni.png")).body.error, "master_only");
        assert.equal((await write(player, "Games/Medya/Media/Characters/not.txt")).body.error, "media_type");
        assert.equal((await write(player, "Games/Medya/not.json")).body.error, "master_only");
        assert.equal((await write(player, "LanguageData/sozluk.json")).body.error, "master_only");
        assert.ok((await write(player, "Data/Settings/ayar.json")).body.ok);
        assert.equal((await rpc(player, id, "fs.delete", { path: "Games/Medya/Media/Characters/yeni.png" })).body.error, "master_only");
        assert.ok((await write(master, "Games/Medya/Media/Characters/yeni.png")).body.ok);
        const upload = (who, path) => who.request(`/t/${id}/upload?path=${encodeURIComponent(path)}`, { method: "POST", body: Buffer.from([1, 2]) });
        assert.ok((await upload(player, "Games/Medya/Media/Characters/p.png")).body.ok);
        assert.equal((await upload(player, "Games/Medya/Media/Characters/p.png")).status, 403);
    } finally {
        await app.close();
    }
});
