"use strict";
const assert = require("node:assert/strict"),
    test = require("node:test");
const { operationsHarness } = require("./helpers/adventure-operations");
const { deferred } = require("./helpers/adventure-session");

test("actual native export drains writes and serializes a queued load until the snapshot finishes", async () => {
    const h = operationsHarness(),
        c = h.ctx,
        started = deferred(),
        gate = deferred();
    c.__alekDataExport = async () => {
        started.resolve();
        await gate.promise;
        return { ok: true, games: 2, files: 7 };
    };
    const exporting = c.exportAllMeggyData();
    await started.promise;
    const loading = c.loadAdventureRuntime(c.adventureRegistry.adventures[1], { persistCurrent: false });
    assert.equal(await c.exportAllMeggyData(), false);
    await Promise.resolve();
    assert(!h.log.includes("seed:B"));
    assert.equal(c.__ALEK_DATA_TRANSFER_LOCK__, true);
    gate.resolve();
    assert.equal(await exporting, true);
    assert.equal(await loading, true);
    assert.equal(c.__ALEK_DATA_TRANSFER_LOCK__, false);
    assert.equal(c.activeAdventure.id, "B");
});

test("successful import keeps saves, loads and record mutations blocked until reload", async () => {
    const h = operationsHarness(),
        c = h.ctx,
        started = deferred(),
        gate = deferred();
    const importing = c.joaAdventureTransfers.run("import", async () => {
        started.resolve();
        await gate.promise;
        return { ok: true, importedAdventures: 1 };
    });
    await started.promise;
    const loading = c.loadAdventureRuntime(c.adventureRegistry.adventures[1], { persistCurrent: false });
    gate.resolve();
    assert.equal(await importing, true);
    assert.equal(await loading, false);
    assert.equal(c.__ALEK_DATA_TRANSFER_LOCK__, true);
    assert.equal(c.joaSession.capture().ready, false);
    assert.equal(await c.saveToDB(null), false);
    assert.equal(await c.resetRuntimeWithoutAdventure(), false);
    assert.equal(await c.joaAdventureRecords.rename("A", "Wrong"), false);
    await c.persistNewDataModel();
    assert.equal(h.writes.length, 0);
    assert(!h.log.includes("seed:B"));
    h.flush();
    assert(h.log.includes("reload"));
});

for (const result of [
    { ok: true, cancelled: true },
    { ok: false, error: "native failed" },
]) {
    test(`cancelled or failed import releases session and permits retry: ${JSON.stringify(result)}`, async () => {
        const h = operationsHarness(),
            c = h.ctx;
        assert.equal(await c.joaAdventureTransfers.run("import", async () => result), result.ok);
        assert.equal(c.__ALEK_DATA_TRANSFER_LOCK__, false);
        assert.equal(c.joaSession.capture().ready, true);
        assert.equal(h.timers.size, 0);
        c.__alekDataExport = async () => ({ ok: true, games: 2 });
        assert.equal(await c.exportAllMeggyData(), true);
    });
}

test("stale import callback is rejected before opening native picker or writing files", async () => {
    const h = operationsHarness(),
        c = h.ctx,
        owner = c.joaSession.capture();
    await c.loadAdventureRuntime(c.adventureRegistry.adventures[1], { persistCurrent: false });
    let called = false;
    assert.equal(
        await c.joaAdventureTransfers.run(
            "import",
            async () => {
                called = true;
            },
            owner,
        ),
        false,
    );
    assert.equal(called, false);
    assert.notEqual(c.__ALEK_DATA_TRANSFER_LOCK__, true);
});

test("failure before transfer starts never calls native export and leaves the queue usable", async () => {
    const h = operationsHarness(),
        c = h.ctx;
    c.adventureManagerShade.isConnected = false;
    let resumed = false;
    c.__alekNavigateBasicSurface = async () => {
        resumed = true;
    };
    c.persistNewDataModel = async () => {
        throw Error("save failed");
    };
    c.__dataBaselineReady = true;
    let called = false;
    c.__alekDataExport = async () => {
        called = true;
        return { ok: true };
    };
    assert.equal(await c.exportAllMeggyData(), false);
    assert.equal(called, false);
    assert.equal(c.joaSession.capture().ready, true);
    assert.equal(resumed, true);
    c.persistNewDataModel = async () => [];
    assert.equal(await c.exportAllMeggyData(), true);
});

async function importUnderCore(load, items = [{ name: "native-smoke.alek", type: "file" }]) {
    const h = operationsHarness(),
        c = h.ctx,
        calls = [];
    c.__ALEK_LOADED_BUILD__ = { entry: "Alekrythae.alek" };
    c.__alekList = async (path) => {
        calls.push(`list:${path}`);
        return { ok: true, items };
    };
    c.__alekLoad = async (entry) => {
        calls.push(`load:${entry}`);
        return load();
    };
    assert.equal(await c.joaAdventureTransfers.run("import", async () => ({ ok: true, importedAdventures: 1 })), true);
    h.flush();
    for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    return { h, calls };
}

test("import under Core rebuilds the document through alek.load instead of a black about:blank reload", async () => {
    const { h, calls } = await importUnderCore(() => new Promise(() => {}));
    assert.deepEqual(calls, ["list:", "load:native-smoke.alek"]);
    assert(!h.log.includes("reload"), "location.reload() empties the NavigateToString document");
    assert.equal(h.ctx.__ALEK_DATA_TRANSFER_LOCK__, true);
});

test("a refused Core reload keeps the imported runtime locked and tells the user to reopen", async () => {
    const { h, calls } = await importUnderCore(async () => ({ ok: false, error: "not_found" }));
    assert.deepEqual(calls, ["list:", "load:native-smoke.alek"]);
    assert(!h.log.includes("reload"));
    assert.equal(h.ctx.__ALEK_DATA_TRANSFER_LOCK__, true);
    assert(h.notices.some((message) => message.includes("kapatıp yeniden aç")));
});

test("the reload entry prefers the manifest entry and never guesses between several .alek files", () => {
    const { chooseEntry } = operationsHarness().ctx.AlekrythaeHostReload;
    const file = (name) => ({ name, type: "file" });
    const memory = [file("native-smoke.alek.json"), { name: "Games.alek", type: "directory" }];
    assert.equal(chooseEntry([file("Kopya.alek"), file("ALEKRYTHAE.alek")], "Alekrythae.alek"), "ALEKRYTHAE.alek");
    assert.equal(chooseEntry([...memory, file("native-smoke.alek")], "Alekrythae.alek"), "native-smoke.alek");
    assert.equal(chooseEntry([file("A.alek"), file("B.alek")], "Alekrythae.alek"), "");
    assert.equal(chooseEntry(memory, "Alekrythae.alek"), "");
    assert.equal(chooseEntry(undefined, "Alekrythae.alek"), "");
});
