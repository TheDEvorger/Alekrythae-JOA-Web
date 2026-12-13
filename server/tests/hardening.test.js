"use strict";
// Hardening for tables that strangers may join: what table members write can be shown to others
// but never run as a page, carry markup, take over someone's live channel or fill the host.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { startServer, client, temp } = require("./helpers");
const { neutralizeMarkup } = require("../sync/access/markup");
const { PlayerQuota } = require("../storage/player-files");
const { Tables, PLAYERS_PER_TABLE, JOIN_ATTEMPTS_PER_MINUTE } = require("../tables/tables");

const REMOTE = { "X-Forwarded-For": "203.0.113.9" };
const rpc = (browser, id, op, payload) => browser.request(`/t/${id}/rpc`, { method: "POST", body: { op, payload } });

async function setup(base) {
    const master = client(base);
    const created = await master.request("/api/tables", { method: "POST", body: { name: "Kale", masterName: "Ayla", masterPassword: "ayla-1" } });
    const { id, invite } = created.body.table;
    const player = client(base);
    const joined = await player.request(`/api/tables/${id}/join`, { method: "POST", body: { invite, name: "Deniz", password: "deniz-1" }, headers: REMOTE });
    assert.equal(joined.body.created, true);
    await rpc(master, id, "db.game.ensure", { folder: "Kale", mode: "real_world" });
    return { id, master, player };
}

test("member files are sandboxed; pages, scripts and styles are downloads, never documents", async () => {
    const app = await startServer();
    try {
        const { id, master } = await setup(app.base);
        assert.ok((await rpc(master, id, "fs.writeText", { path: "Games/Kale/Media/sayfa.html", content: "<script>alert(1)</script>" })).body.ok);
        assert.ok((await rpc(master, id, "fs.writeText", { path: "Games/Kale/Media/resim.svg", content: "<svg xmlns='http://www.w3.org/2000/svg'/>" })).body.ok);
        const get = (file) => master.request(`/t/${id}/fs/${file}`, { raw: true });
        const page = await get("Games/Kale/Media/sayfa.html");
        assert.match(page.headers.get("content-security-policy"), /sandbox/);
        assert.equal(page.headers.get("content-type"), "text/plain; charset=utf-8");
        assert.equal(page.headers.get("content-disposition"), "attachment");
        const picture = await get("Games/Kale/Media/resim.svg");
        assert.equal(picture.headers.get("content-type"), "image/svg+xml");
        assert.match(picture.headers.get("content-security-policy"), /default-src 'none'.*sandbox/);
        assert.equal(picture.headers.get("content-disposition"), null);
        const product = await get("Assets/Bluemoon.png");
        assert.equal(product.status, 200);
        assert.equal(product.headers.get("content-security-policy"), null);
        assert.equal(product.headers.get("cross-origin-resource-policy"), "same-origin");
        assert.match(product.headers.get("permissions-policy"), /microphone=\(\)/);
    } finally {
        await app.close();
    }
});

test("players add only pictures, sound and video to shared Media, within the file size limit", async () => {
    const app = await startServer();
    try {
        const { id, player } = await setup(app.base);
        const write = (file) => rpc(player, id, "fs.writeText", { path: `Games/Kale/Media/${file}`, content: "x" });
        for (const file of ["sayfa.html", "kod.js", "stil.css", "not.txt", "resim.svg.html", "uzantisiz"])
            assert.equal((await write(file)).body.error, "media_type", file);
        assert.ok((await write("Portre.PNG")).body.ok);
        const upload = (file, body) => player.request(`/t/${id}/upload?path=${encodeURIComponent(`Games/Kale/Media/${file}`)}`, { method: "POST", body });
        assert.ok((await upload("ses.ogg", Buffer.from([1, 2, 3]))).body.ok);
        assert.equal((await upload("sayfa.htm", Buffer.from("<p>"))).body.error, "media_type");
        const big = await upload("dev.png", Buffer.alloc(32 * 1024 ** 2 + 1));
        assert.equal(big.status, 413);
        assert.match(big.body.message, /çok büyük/);
    } finally {
        await app.close();
    }
});

test("player quota: settings folder cap and an hourly media budget", () => {
    const playerRoot = temp("quota");
    try {
        const roots = { playerRoot, tableRoot: path.join(playerRoot, "masa"), productRoot: playerRoot };
        const quota = new PlayerQuota();
        fs.writeFileSync(path.join(playerRoot, "eski.bin"), "");
        fs.truncateSync(path.join(playerRoot, "eski.bin"), 63 * 1024 ** 2);
        assert.equal(quota.check(roots, "p1", "Data/Settings/yeni.json", 2 * 1024 ** 2)?.error, "settings_full");
        assert.equal(quota.check(roots, "p1", "Data/Settings/eski.bin", 2 * 1024 ** 2), null, "replacing a file counts once");
        assert.equal(quota.check(roots, "p1", "Data/Settings/a.json", 33 * 1024 ** 2)?.error, "file_too_large");
        for (let index = 0; index < 12; index++) assert.equal(quota.check(roots, "p1", `Games/Kale/Media/${index}.png`, 32 * 1024 ** 2), null);
        assert.equal(quota.check(roots, "p1", "Games/Kale/Media/fazla.png", 1)?.error, "media_quota");
        assert.equal(quota.check(roots, "p2", "Games/Kale/Media/baska.png", 1), null, "budgets are per player");
    } finally {
        fs.rmSync(playerRoot, { recursive: true, force: true });
    }
});

test("markup: only a player's new text is neutralized; stored text and plain '<' stay", () => {
    const stored = { list: [{ id: "a", text: "<b>Anlatıcı</b>" }] };
    const incoming = { list: [{ id: "a", text: "<b>Anlatıcı</b>" }, { id: "b", text: "<img src=x onerror=alert(1)>", note: "a < b, <3" }], n: 2 };
    const out = neutralizeMarkup(incoming, stored);
    assert.equal(out.list[0], incoming.list[0], "unchanged branches keep their identity");
    assert.equal(out.list[1].text, "‹img src=x onerror=alert(1)>");
    assert.equal(out.list[1].note, "a < b, <3");
    assert.equal(neutralizeMarkup(stored, stored), stored);
    assert.equal(neutralizeMarkup({ t: "<!-- x --></p><?x>" }, undefined).t, "‹!-- x -->‹/p>‹?x>");
});

test("a player's markup reaches the table as plain text; the master's text is kept", async () => {
    const app = await startServer();
    try {
        const { id, master, player } = await setup(app.base);
        await rpc(master, id, "db.game.writeBatch", { folder: "Kale", documents: [{ key: "characters", data: { characters: [{ id: "npc", name: "<b>Usta</b>" }] } }] });
        const saved = await rpc(player, id, "db.game.writeBatch", {
            folder: "Kale", documents: [{ key: "characters", baseRev: 1, data: { characters: [{ id: "npc", name: "<b>Usta</b>" },
                { id: "pc", name: '<meta http-equiv="refresh" content="0;url=https://kotu.example">Deniz', note: "2 < 3" }] } }],
        });
        assert.equal(saved.body.claimed, "pc");
        assert.equal(saved.body.refused, false, "neutralized text is not reported as a refusal");
        const pc = (doc) => doc.characters.find((c) => c.id === "pc");
        assert.equal(pc(saved.body.merged.characters).name, '‹meta http-equiv="refresh" content="0;url=https://kotu.example">Deniz');
        const read = (await rpc(master, id, "db.game.read", { folder: "Kale", key: "characters" })).body.data;
        assert.equal(pc(read).name, pc(saved.body.merged.characters).name);
        assert.equal(pc(read).note, "2 < 3");
        assert.equal(read.characters.find((c) => c.id === "npc").name, "<b>Usta</b>");
    } finally {
        await app.close();
    }
});

test("tables: accounts per table are capped and sign-in bursts are rate limited", () => {
    const dataRoot = temp("limits");
    try {
        const tables = new Tables(dataRoot);
        const { table } = tables.create({ name: "Dolu", masterName: "Ayla", masterPassword: "ayla-1" });
        for (let index = 1; index < PLAYERS_PER_TABLE; index++) table.players[`p_${index}`] = { id: `p_${index}`, name: `Oyuncu ${index}`, role: "player" };
        assert.equal(tables.join(table.id, { invite: table.invite, name: "Geç Kalan", password: "gec-1" }).error, "table_full");
        const busy = new Tables(path.join(dataRoot, "kalabalik"));
        const open = busy.create({ name: "Kalabalık", masterName: "Ayla", masterPassword: "ayla-1" }).table;
        for (let index = 0; index < JOIN_ATTEMPTS_PER_MINUTE; index++)
            assert.notEqual(busy.join(open.id, { invite: open.invite, name: `Hızlı ${index}`, password: "x" }).error, "too_many_attempts");
        assert.equal(busy.join(open.id, { invite: open.invite, name: "Bir fazla", password: "hizli-1" }).error, "too_many_attempts");
    } finally {
        fs.rmSync(dataRoot, { recursive: true, force: true });
    }
});

// Opens the live WebSocket as `browser` but under the tab id `clientId`.
function channel(base, browser, id, clientId) {
    const cookie = [...browser.jar].map(([key, value]) => `${key}=${value}`).join("; ");
    const socket = new WebSocket(`${base.replace("http", "ws")}/t/${id}/live?client=${clientId}`, { headers: { Cookie: cookie, Origin: base } });
    const closed = new Promise((resolve) => socket.addEventListener("close", () => resolve(true)));
    const opened = new Promise((resolve) => {
        socket.onopen = () => resolve(true);
        socket.onerror = () => resolve(false);
    });
    return { socket, opened, closed };
}

test("live channel: a tab id belongs to its player, and one player's tabs are capped", async () => {
    const app = await startServer();
    try {
        const { id, master, player } = await setup(app.base);
        const own = channel(app.base, master, id, master.clientId);
        assert.equal(await own.opened, true);
        assert.equal(await channel(app.base, player, id, master.clientId).opened, false, "another player cannot take the tab over");
        const events = await player.request(`/t/${id}/events?client=${master.clientId}`);
        assert.equal(events.status, 409);
        // Opened one after another, so the first tab is the oldest one.
        const tabs = [];
        for (let index = 0; index < 8; index++) {
            tabs.push(channel(app.base, player, id, `sekme-${index}-abcdef`));
            assert.equal(await tabs[index].opened, true);
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
        const ninth = channel(app.base, player, id, "sekme-9-abcdef");
        assert.equal(await ninth.opened, true);
        assert.equal(await Promise.race([tabs[0].closed, new Promise((resolve) => setTimeout(() => resolve(false), 8000))]), true, "oldest tab closed");
        for (const tab of [own, ...tabs, ninth]) tab.socket.close();
    } finally {
        await app.close();
    }
});
