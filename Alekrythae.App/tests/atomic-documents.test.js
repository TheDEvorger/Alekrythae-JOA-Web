"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
require("../modules/adventures/persistence/atomic-documents.js");
const {create, journalKey} = globalThis.AlekrythaeDocumentStore;
const clone = value => JSON.parse(JSON.stringify(value));

function fixture(failAt = 0) {
    const disk = new Map(), attempts = [];
    let count = 0;
    const api = {
        async read(folder, key) {
            const id = `${folder}/${key}`;
            return {ok: true, exists: disk.has(id), data: disk.has(id) ? clone(disk.get(id)) : null};
        },
        async write(folder, key, value) {
            attempts.push({folder, key});
            if (++count === failAt) return {ok: false, error: "injected disk failure"};
            disk.set(`${folder}/${key}`, clone(value));
            return {ok: true};
        }
    };
    disk.set("A/characters", {parent: "root"});
    disk.set("A/story", {pawn: {x: 100, z: 100}});
    return {disk, api, attempts, store: create(api)};
}

for (let boundary = 1; boundary <= 5; boundary++) {
    test(`crash/failure at write boundary ${boundary} preserves a complete transition`, async () => {
        const f = fixture(boundary);
        const changes = [{key: "characters", data: {parent: "character:B"}},
            {key: "story", data: {pawn: null}}];
        if (boundary === 1) await assert.rejects(f.store.writeBatch("A", changes));
        else assert.equal((await f.store.writeBatch("A", changes)).ok, true);
        // Reopen using only the bytes that survived; no in-memory state is reused.
        const reopened = create(f.api);
        const people = await reopened.read("A", "characters");
        const world = await reopened.read("A", "story");
        assert.equal(people.data.parent, boundary === 1 ? "root" : "character:B");
        assert.deepEqual(world.data.pawn, boundary === 1 ? {x: 100, z: 100} : null);
        assert.equal(await reopened.flush("A"), true);
    });
}

test("pending committed documents survive a later unrelated save", async () => {
    const f = fixture(2);
    assert.equal((await f.store.writeBatch("A", [
        {key: "characters", data: {parent: "B"}}, {key: "story", data: {pawn: null}}
    ])).projected, false);
    await f.store.write("A", "lore", {title: "New lore"});
    const reopened = create(f.api);
    assert.equal((await reopened.read("A", "characters")).data.parent, "B");
    assert.equal((await reopened.read("A", "lore")).data.title, "New lore");
    assert.deepEqual(f.disk.get(`A/${journalKey}`).documents, []);
});

test("queued saves freeze values and keep adventure ownership", async () => {
    const f = fixture(), input = [{key: "story", data: {name: "A"}}];
    const saved = f.store.writeBatch("A", input);
    input[0].data.name = "B";
    await Promise.all([saved, f.store.write("B", "story", {name: "B"})]);
    assert.equal((await f.store.read("A", "story")).data.name, "A");
    assert.equal((await f.store.read("B", "story")).data.name, "B");
});

test("invalid or unreadable journal never becomes an empty successful load", async () => {
    const f = fixture();
    f.disk.set(`A/${journalKey}`, {schemaVersion: 88, documents: []});
    await assert.rejects(f.store.read("A", "story"));
    const broken = create({...f.api, read: async () => ({ok: false, error: "read failed"})});
    await assert.rejects(broken.write("A", "story", {}));
    assert.equal(f.attempts.length, 0);
    assert.throws(() => f.store.write(undefined, "story", {}));
    assert.throws(() => f.store.write("A", journalKey, {}));
});
