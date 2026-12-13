"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {DatabaseSync} = require("node:sqlite");
require("../modules/adventures/persistence/atomic-documents.js");
require("../modules/world-state/containment/placement.js");
require("../modules/world-state/containment/legacy-adapter.js");

test("real SQLite reopen keeps character containment and world placement consistent", async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "joa-containment-test-"));
    const files = [path.join(directory, "A.db"), path.join(directory, "B.db")];
    const databases = new Map();
    let failProjection = false;
    const database = folder => {
        assert(["A", "B"].includes(folder));
        if (!databases.has(folder)) {
            const db = new DatabaseSync(path.join(directory, `${folder}.db`));
            db.exec("CREATE TABLE IF NOT EXISTS documents (key TEXT PRIMARY KEY, json_text TEXT NOT NULL)");
            databases.set(folder, db);
        }
        return databases.get(folder);
    };
    const close = () => { for (const db of databases.values()) db.close(); databases.clear(); };
    t.after(() => {
        close();
        for (const file of files) if (fs.existsSync(file)) fs.unlinkSync(file);
        fs.rmdirSync(directory);
    });
    const api = {
        async read(folder, key) {
            const row = database(folder).prepare("SELECT json_text FROM documents WHERE key = ?").get(key);
            return {ok: true, exists: !!row, data: row ? JSON.parse(row.json_text) : null};
        },
        async write(folder, key, data) {
            if (failProjection && key === "world") return {ok: false, error: "injected projection failure"};
            database(folder).prepare("INSERT INTO documents VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET json_text = excluded.json_text")
                .run(key, JSON.stringify(data));
            return {ok: true};
        }
    };
    let store = globalThis.AlekrythaeDocumentStore.create(api);
    const records = ["A", "B"].map((id, index) => ({key: `character:${id}`, type: "character",
        entity: {id, containerKey: "root", name: `Test ${index}`}}));
    const game = {joaTravelGroups: [], infiniteWorldMap: {activeTravelRoutes: [], entities: records.map((record, i) => ({
        key: `pawn:${record.entity.id}`, sourceEntityKey: record.key, type: "joa-entity",
        x: i * 10000, z: i * 20000, layerKey: "surface"
    }))}};
    const save = async () => (await store.writeBatch("A", [
        {key: "characters", data: records}, {key: "world", data: game}
    ])).ok;
    const adapter = globalThis.AlekrythaeContainmentAdapter.create({
        records: () => records, parentOf: entity => entity.containerKey,
        setParent: (entity, type, key) => { entity.containerKey = key; return true; },
        getMap: () => game.infiniteWorldMap, makeId: () => "new-pawn",
        rebuildMembers() {}, commitGroups() {}, save
    });
    await save();
    await store.write("B", "characters", [{id: "A", name: "Other adventure"}]);
    failProjection = true;
    assert.equal((await adapter.execute(game, "character:A", "character:B")).ok, true);
    close();
    store = globalThis.AlekrythaeDocumentStore.create(api);
    const reopenedCharacters = (await store.read("A", "characters")).data;
    const reopenedGame = (await store.read("A", "world")).data;
    assert.equal(reopenedCharacters[0].entity.containerKey, "character:B");
    assert.equal(reopenedGame.infiniteWorldMap.entities.length, 1);
    assert.equal(reopenedGame.infiniteWorldMap.entities[0].sourceEntityKey, "character:B");
    assert.equal((await store.read("B", "characters")).data[0].name, "Other adventure");
    failProjection = false;
    assert.equal(await store.flush("A"), true);
    assert.equal((await api.read("A", "world")).data.infiniteWorldMap.entities.length, 1);
});
