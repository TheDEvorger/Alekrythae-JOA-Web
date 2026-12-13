"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), vm = require("node:vm"), fs = require("node:fs"), path = require("node:path");
const ctx = vm.createContext({ Date });
vm.runInContext(fs.readFileSync(path.join(__dirname, "../modules/adventures/persistence/portable-import.js"), "utf8"), ctx);
const api = ctx.AlekrythaePortableImport;
const file = path => ({ path, size: 3, sha256: "a".repeat(64) });
test("portable import rejects duplicate, traversal, device and alternate stream paths before any writes", () => {
    for (const raw of ["Games/../a", "Data/CON.txt", "Data/a:stream", "Games/A./b", "Data//a", "Data/./a"])
        assert.throws(() => api.validatePaths([file(raw)]), /Güvenli olmayan/);
    assert.throws(() => api.validatePaths([file("Games/A/game.db"), file("Games/a/Game.db")]), /Yinelenen/);
});
test("fallback importing the same folder uses fresh game storage and retains original registry/history", async () => {
    const written = [], documents = [], registry = { adventures: [{ id: "original", folder: "DND", name: "DND" }] };
    let committed, removed = false;
    await api.restore({ files: [file("Games/DND/game.db"), file("Data/Portraits/ışık.png")] }, {
        registry: async () => registry, backup: async () => {}, id: () => "new", exists: async () => false,
        write: async (target, data) => written.push([target, data.path]),
        read: async (_folder, key) => ({ ok: true, exists: key === "chronicle", data: { schemaVersion: 1, pages: 0, note: "öykü" } }),
        document: async (folder, key, data) => documents.push({ folder, key, data }), commit: async value => { committed = value; },
        remove: async () => { removed = true; },
    });
    assert(written.every(([target]) => target.startsWith("Games/Import_new/")));
    assert.equal(registry.adventures.length, 1); assert.equal(committed.adventures.length, 2);
    assert.equal(committed.adventures[0].id, "original"); assert.equal(documents[0].folder, "Import_new"); assert.equal(removed, false);
});
test("failed fallback import removes only its fresh folders and never activates a partial adventure", async () => {
    let committed = false; const removed = [];
    await assert.rejects(api.restore({ files: [file("Games/DND/game.db")] }, {
        registry: async () => ({ adventures: [] }), backup: async () => {}, id: () => "fresh", exists: async () => false,
        write: async () => { throw Error("disk full"); }, commit: async () => { committed = true; }, remove: async folder => removed.push(folder),
    }), /disk full/);
    assert.deepEqual(removed, ["Import_fresh"]); assert.equal(committed, false);
});
test("portable metadata and covers survive, while a missing history page prevents activation", async () => {
    for (const missing of [false, true]) {
        let committed, removed = false;
        const data = { adventures: [{ folder: "A", name: "Gümüş Öykü", mode: "dnd", cover: "Games/A/Media/ay.png" }],
            files: [file("Games/A/game.db")] };
        const restoring = api.restore(data, {
            registry: async () => ({ adventures: [] }), backup: async () => {}, id: () => "fresh", exists: async () => false,
            write: async () => {}, read: async (_folder, key) => ({ ok: true, exists: key === "chronicle" || key.startsWith("chronicle_") && !missing,
                data: key === "chronicle" ? { schemaVersion: 1, pages: 1 } : { events: [] } }), document: async () => {},
            commit: async registry => { committed = registry; }, remove: async () => { removed = true; },
        });
        if (missing) { await assert.rejects(restoring, /sayfası eksik/); assert.equal(committed, undefined); assert(removed); }
        else {
            await restoring; const record = committed.adventures[0];
            assert.match(record.name, /Gümüş Öykü/); assert.equal(record.mode, "dnd"); assert.equal(record.cover, "Games/Import_fresh/Media/ay.png");
        }
    }
});
