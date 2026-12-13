"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { temp, productRoot } = require("./helpers");
const games = require("../storage/game-db");
const files = require("../storage/files");
const registry = require("../storage/registry");
const { commitBatch } = require("../sync/batch");
const owners = require("../storage/owners");
const { loadChronicle } = require("../sync/chronicle");
const { splitRelative, normalizeFolder } = require("../storage/paths");

const chronicle = loadChronicle(productRoot);
const story = (messages) => ({ messages, game: { time: { year: 24000, month: 1, day: 1, hour: 8, minute: 0, second: 0 } } });

test("paths reject traversal, absolute, device and trailing-dot names", () => {
    for (const bad of ["../x", "a/../b", "/etc", "C:/x", "a//b", "con.txt", "a/b.", "a\u0000b"]) assert.equal(splitRelative(bad), null, bad);
    assert.deepEqual(splitRelative("Games/Ałek’ryŧhæ/Media/a.png"), ["Games", "Ałek’ryŧhæ", "Media", "a.png"]);
    assert.equal(normalizeFolder("  Ałek’ryŧhæ "), "Ałek’ryŧhæ");
    assert.equal(normalizeFolder("a/b"), "");
});

test("virtual file zones: product read-only, table shared, settings per player, databases hidden", () => {
    const dir = temp("zones");
    const a = { productRoot, tableRoot: path.join(dir, "root"), playerRoot: path.join(dir, "pa") };
    const b = { ...a, playerRoot: path.join(dir, "pb") };
    assert.equal(files.handle(a, "fs.writeText", { path: "Assets/x.txt", content: "x" }).error, "read_only");
    assert.equal(files.handle(a, "fs.writeText", { path: "Notes/x.md", content: "x" }).error, "outside_table");
    assert.equal(files.handle(a, "fs.readText", { path: "Games/X/game.db" }).error, "protected_path");
    assert.ok(files.handle(a, "fs.readText", { path: "Alekrythae.App/manifest.json" }).ok);
    assert.ok(files.handle(a, "fs.writeText", { path: "Data/Settings/music.json", content: "A" }).ok);
    assert.equal(files.handle(b, "fs.readText", { path: "Data/Settings/music.json" }).error, "not_found");
    assert.ok(files.handle(a, "fs.writeBinary", { path: "Games/X/Media/a.bin", base64: "AQID" }).ok);
    assert.deepEqual([...fs.readFileSync(path.join(a.tableRoot, "Games/X/Media/a.bin"))], [1, 2, 3]);
    fs.rmSync(dir, { recursive: true, force: true });
});

test("two stale writers are merged, nobody's change is lost and revisions advance", async () => {
    const dir = temp("batch");
    games.ensureGame(dir, productRoot, "Deneme", "real_world");
    const target = games.gameFolder(dir, "Deneme");
    const first = await commitBatch({ target, documents: [{ key: "characters", data: { characters: [{ id: "a", hp: 10, mp: 5 }] } }], chronicle });
    const base = first.revs.characters;
    const gm = commitBatch({ target, documents: [{ key: "characters", baseRev: base, data: { characters: [{ id: "a", hp: 4, mp: 5 }] } }], chronicle });
    const player = commitBatch({ target, documents: [{ key: "characters", baseRev: base, data: { characters: [{ id: "a", hp: 10, mp: 1 }, { id: "b" }] } }], chronicle });
    const [one, two] = await Promise.all([gm, player]);
    assert.equal(one.merged.characters, undefined);
    assert.deepEqual(two.merged.characters, { characters: [{ id: "a", hp: 4, mp: 1 }, { id: "b" }] });
    const stored = games.readDocument(target, "characters");
    assert.deepEqual(stored.data, two.merged.characters);
    assert.equal(stored.rev, base + 2);
    fs.rmSync(dir, { recursive: true, force: true });
});

test("concurrent batches keep one gap-free chronicle", async () => {
    const dir = temp("chronicle");
    games.ensureGame(dir, productRoot, "Kronik", "real_world");
    const target = games.gameFolder(dir, "Kronik");
    await commitBatch({ target, documents: [{ key: "story", data: story([]) }], chronicle });
    const writes = Array.from({ length: 12 }, (_, index) =>
        commitBatch({ target, documents: [{ key: "story", baseRev: 1, data: story([{ id: `m${index}`, text: `Söz ${index}` }]) }], chronicle }));
    await Promise.all(writes);
    const index = games.readDocument(target, "chronicle").data;
    let sequence = 0;
    for (let page = 1; page <= index.pages; page++)
        for (const event of games.readDocument(target, `chronicle_${String(page).padStart(8, "0")}`).data.events) assert.equal(event.sequence, ++sequence);
    assert.equal(sequence, index.nextSequence - 1);
    assert.equal(games.readDocument(target, "story").data.messages.length, 12);
    fs.rmSync(dir, { recursive: true, force: true });
});

test("only the master changes the adventure list; each player keeps their own open adventure", async () => {
    const dir = temp("registry");
    const record = (id) => ({ id, name: `Macera ${id}`, folder: `M-${id}`, mode: "alekrytha" });
    const start = registry.readRegistry(dir, "p1");
    await registry.writeRegistry(dir, { playerId: "p1", isMaster: true, baseRev: start.rev, data: { activeId: "a", adventures: [record("a")] } });
    const seen = registry.readRegistry(dir, "p2");
    await registry.writeRegistry(dir, { playerId: "p1", isMaster: true, baseRev: seen.rev, data: { activeId: "a", adventures: [record("a"), record("b")] } });
    const stale = await registry.writeRegistry(dir, { playerId: "p2", isMaster: false, baseRev: seen.rev, data: { activeId: "b", adventures: [record("c")] } });
    assert.deepEqual(stale.merged.map((item) => item.id).sort(), ["a", "b"]);
    assert.equal(stale.changed, false);
    assert.equal(registry.readRegistry(dir, "p2").data.activeId, "b");
    assert.equal(registry.readRegistry(dir, "p1").data.activeId, "a");
    fs.rmSync(dir, { recursive: true, force: true });
});

test("a player hears about undone edits only, not about defaults their client filled in", async () => {
    const dir = temp("refusal");
    games.ensureGame(dir, productRoot, "Masa", "real_world");
    const target = games.gameFolder(dir, "Masa");
    const npc = { id: "npc", name: "Muhafız", storyRole: "Rehber", containerKey: "root" };
    const pc = { id: "pc", name: "Kahraman", hp: 10, containerKey: "root" };
    await commitBatch({ target, documents: [{ key: "characters", data: { characters: [npc, pc] } }], chronicle });
    assert.ok(owners.assignOwner(target, { characterId: "pc", playerId: "p1", actor: { role: "master", id: "m" } }).ok);
    const send = (key, data) =>
        commitBatch({ target, documents: [{ key, baseRev: games.readDocument(target, key)?.rev || 0, data }], chronicle, access: { role: "player", playerId: "p1" } });
    const stored = () => games.readDocument(target, "characters").data.characters;

    const filled = await send("characters", { characters: [{ ...npc, sheetModules: { stats: true }, identityAccent: "#e9bb6d" }, { ...pc, hp: 7 }] });
    assert.equal(filled.refused, false, "defaults on an NPC are dropped silently");
    assert.deepEqual([stored()[0].sheetModules, stored()[1].hp], [undefined, 7]);
    const seeded = await send("groups", { groups: [{ id: "g1", name: "24 Irk" }] });
    assert.equal(seeded.refused, false, "a catalogue seed is dropped silently");

    const edited = await send("characters", { characters: [{ ...npc, storyRole: "Hain" }, { ...pc, hp: 7 }] });
    assert.equal(edited.refused, true);
    assert.equal(edited.merged.characters.characters[0].storyRole, "Rehber");
    const removed = await send("characters", { characters: [{ ...pc, hp: 7 }] });
    assert.equal(removed.refused, true, "deleting the NPC comes back");
    assert.equal(stored().length, 2);
    fs.rmSync(dir, { recursive: true, force: true });
});
