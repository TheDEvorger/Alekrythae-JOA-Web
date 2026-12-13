"use strict";
const assert = require("node:assert/strict"),
    test = require("node:test");
const { operationsHarness } = require("./helpers/adventure-operations");
const { deferred } = require("./helpers/adventure-session");

test("rename waits for pending writes, then blocks loads and saves through native move and registry commit", async () => {
    const h = operationsHarness(),
        c = h.ctx,
        write = deferred(),
        moving = deferred(),
        moved = deferred();
    c.__alekPersistenceQueue = write.promise;
    c.__alekGameRename = async (from, to) => {
        h.log.push(`move:${from}:${to}`);
        moving.resolve();
        await moved.promise;
        return { ok: true };
    };
    const owner = c.joaSession.capture(),
        renamed = c.joaAdventureRecords.rename("A", "Renamed", owner);
    await Promise.resolve();
    await Promise.resolve();
    assert(!h.log.some((entry) => entry.startsWith("move:")));
    write.resolve();
    await moving.promise;
    assert.equal(await c.saveToDB(null), false);
    assert.equal(c.joaSession.capture().ready, false);
    const loading = c.loadAdventureRuntime(c.adventureRegistry.adventures[1], { persistCurrent: false });
    await Promise.resolve();
    assert(!h.log.includes("seed:B"));
    moved.resolve();
    assert.equal(await renamed, true);
    assert.equal(await loading, true);
    assert.equal(c.adventureRegistry.adventures[0].folder, "Renamed");
    assert.equal(c.adventureRegistry.adventures[0].cover, "Games/Renamed/Media/cover.png");
    assert.equal(c.activeAdventure.id, "B");
    assert(h.log.indexOf("registry:A:Renamed,B") < h.log.indexOf("seed:B"));
    assert.equal(c.joaSession.isCurrent(owner), false);
});

test("queued stale rename and delete cannot touch records after a load or A-B-A revisit", async () => {
    const h = operationsHarness(),
        c = h.ctx,
        owner = c.joaSession.capture();
    const load = c.loadAdventureRuntime(c.adventureRegistry.adventures[1], { persistCurrent: false });
    const rename = c.joaAdventureRecords.rename("A", "Wrong", owner),
        remove = c.joaAdventureRecords.remove("A", owner);
    await load;
    assert.equal(await rename, false);
    assert.equal(await remove, false);
    await c.loadAdventureRuntime(c.adventureRegistry.adventures[0], { persistCurrent: false });
    assert.equal(await c.joaAdventureRecords.remove("A", owner), false);
    assert(!h.log.some((entry) => /^(move|delete):/.test(entry)));
});

test("rename registry failure moves the folder back and permits a later retry", async () => {
    const h = operationsHarness(),
        c = h.ctx,
        write = c.writeAdventureRegistry;
    // The real adapter captures the writer at construction.
    c.writeAdventureRegistry = async () => {
        throw Error("registry failed");
    };
    h.init("joaAdventureRecords");
    await assert.rejects(c.joaAdventureRecords.rename("A", "Renamed"), /registry failed/);
    assert.equal(c.activeAdventure.folder, "A");
    assert.equal(c.activeAdventure.cover, "Games/A/Media/cover.png");
    assert.equal(c.joaSession.capture().ready, true);
    assert(h.log.includes("move:Renamed:A"));
    c.writeAdventureRegistry = write;
    h.init("joaAdventureRecords");
    assert.equal(await c.joaAdventureRecords.rename("A", "Renamed"), true);
    assert.equal(c.activeAdventure.folder, "Renamed");
});

for (const fallback of [true, false]) {
    test(`active deletion ${fallback ? "loads fallback" : "clears last adventure"} without nested queue deadlock or resurrection`, async () => {
        const h = operationsHarness(),
            c = h.ctx,
            started = deferred(),
            gate = deferred(),
            record = c.activeAdventure;
        if (!fallback) c.adventureRegistry.adventures.length = 1;
        c.__alekGameDelete = async () => {
            started.resolve();
            await gate.promise;
            return { ok: true };
        };
        const removing = c.joaAdventureRecords.remove("A");
        await started.promise;
        assert.equal(await c.saveToDB(null), false);
        const loading = c.loadAdventureRuntime(record, { persistCurrent: false });
        gate.resolve();
        assert.equal(await removing, true);
        assert.equal(await loading, false);
        assert.equal(c.activeAdventure?.id || null, fallback ? "B" : null);
        assert(!h.log.includes("seed:A"));
        assert.equal(c.joaSession.capture().ready, true);
    });
}

test("failed native deletion keeps identity and registry; retry remains available", async () => {
    const h = operationsHarness(),
        c = h.ctx;
    c.__alekGameDelete = async () => ({ ok: false, error: "locked file" });
    await assert.rejects(c.joaAdventureRecords.remove("A"), /locked file/);
    assert.equal(c.activeAdventure.id, "A");
    assert.equal(c.adventureRegistry.adventures.length, 2);
    assert.equal(c.joaSession.capture().ready, true);
});

test("registry failure after deletion cannot save into or recreate the deleted adventure", async () => {
    const h = operationsHarness(),
        c = h.ctx;
    c.writeAdventureRegistry = async () => {
        throw Error("registry failed");
    };
    h.init("joaAdventureRecords");
    await assert.rejects(c.joaAdventureRecords.remove("A"), /registry failed/);
    assert.equal(c.activeAdventure, null);
    assert.equal(await c.saveToDB(null), false);
    assert(!c.adventureRegistry.adventures.some((record) => record.id === "A"));
    assert(!h.log.includes("seed:A"));
});

test("inactive deletion preserves the active adventure and persists only the remaining records", async () => {
    const h = operationsHarness(),
        c = h.ctx;
    assert.equal(await c.joaAdventureRecords.remove("B"), true);
    assert.equal(c.activeAdventure.id, "A");
    assert.deepEqual(
        c.adventureRegistry.adventures.map((record) => record.id),
        ["A"],
    );
    assert(h.log.includes("registry:A:A"));
});

test("a deleted or unknown record cannot be loaded even through a later stale card click", async () => {
    const h = operationsHarness(),
        c = h.ctx,
        record = c.adventureRegistry.adventures[1];
    await c.joaAdventureRecords.remove("B");
    assert.equal(await c.loadAdventureRuntime(record), false);
    assert.equal(await c.loadAdventureRuntime({ id: "unknown", folder: "missing" }), false);
    assert(!h.log.includes("seed:B"));
});

test("creation holds the load queue and publishes the new record only after initialization succeeds", async () => {
    const h = operationsHarness(),
        c = h.ctx,
        gate = deferred(),
        started = deferred();
    c.initializeAdventureModeData = async () => {
        started.resolve();
        await gate.promise;
    };
    const draft = { id: "C", name: "Gamma", folder: "C" };
    const creating = c.joaAdventureRecords.add(draft, { year: 24000 });
    await started.promise;
    assert.equal(c.adventureRegistry.adventures.length, 2);
    assert.equal(await c.saveToDB(null), false);
    const loading = c.loadAdventureRuntime(c.adventureRegistry.adventures[1], { persistCurrent: false });
    gate.resolve();
    assert.equal((await creating).id, "C");
    await loading;
    assert.equal(c.adventureRegistry.adventures.length, 3);
    assert(h.log.indexOf("registry:A:A,B,C") < h.log.indexOf("seed:B"));
});

test("failed creation does not publish a half-initialized record and stale creation does not seed files", async () => {
    const h = operationsHarness(),
        c = h.ctx,
        owner = c.joaSession.capture();
    c.initializeAdventureModeData = async () => {
        throw Error("initialization failed");
    };
    const draft = { id: "C", name: "Gamma", folder: "C" };
    await assert.rejects(c.joaAdventureRecords.add(draft, {}), /initialization failed/);
    assert.equal(c.adventureRegistry.adventures.length, 2);
    assert.equal(c.joaSession.capture().ready, true);
    const seeded = h.log.filter((entry) => entry === "seed:C").length;
    assert.equal(await c.joaAdventureRecords.add(draft, {}, owner), false);
    assert.equal(h.log.filter((entry) => entry === "seed:C").length, seeded);
});

test("cover callback cannot restore an old path after rename; current cover commits preserve identity", async () => {
    const h = operationsHarness(),
        c = h.ctx,
        owner = c.joaSession.capture();
    await c.joaAdventureRecords.rename("A", "Renamed");
    assert.equal(await c.joaAdventureRecords.cover("A", "A", "Games/A/Media/stale.png", owner), false);
    assert.equal(await c.joaAdventureRecords.cover("A", "A", "Games/A/Media/stale.png"), false);
    assert.equal(await c.joaAdventureRecords.cover("A", "Renamed", "Games/Renamed/Media/new.png"), true);
    assert.equal(c.activeAdventure.cover, "Games/Renamed/Media/new.png");
    assert.equal(c.activeAdventure, c.adventureRegistry.adventures[0]);
});
