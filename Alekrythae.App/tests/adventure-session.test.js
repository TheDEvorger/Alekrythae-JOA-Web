"use strict";
const assert = require("node:assert/strict"),
    test = require("node:test");
const { legacyHarness, deferred, clone } = require("./helpers/adventure-session");

test("actual legacy map/group bridge rejects foreign and previous-visit owners before touching canonical data", () => {
    const h = legacyHarness(),
        old = h.bridge.getWorldMapState();
    old.camera.targetX = 45;
    assert.equal(h.bridge.saveWorldMapState(old), true);
    assert.equal(h.game().infiniteWorldMap.camera.targetX, 45);
    assert(!("adventureSession" in h.game().infiniteWorldMap));
    h.switchTo("B");
    const before = clone(h.game()),
        reads = h.normalizations();
    assert.equal(h.bridge.saveWorldMapState(old), false);
    assert.equal(
        h.bridge.saveJoATravelGroups([{ id: "same-id" }], { adventureSession: old.adventureSession }).ok,
        false,
    );
    assert.deepEqual(clone(h.game()), before);
    assert.equal(h.normalizations(), reads);
    h.switchTo("A");
    assert.equal(h.bridge.saveWorldMapState(old), false);
    const fresh = h.bridge.getWorldMapState();
    assert.equal(
        h.bridge.saveJoATravelGroups([{ id: "same-id" }], { adventureSession: fresh.adventureSession }).ok,
        true,
    );
});

test("actual autosave's busy retry keeps its initial owner and cannot cancel a newer timer", async () => {
    const h = legacyHarness();
    h.ctx.joaContainment.busy = true;
    h.ctx.scheduleAutoSave();
    h.flush();
    const oldRetry = [...h.timers.values()][0];
    h.switchTo("B");
    h.ctx.joaContainment.busy = false;
    h.ctx.scheduleAutoSave();
    oldRetry();
    assert.equal(h.timers.size, 1);
    h.flush();
    await h.ctx.__alekPersistenceQueue;
    assert.deepEqual(
        h.writes.map((write) => write.folder),
        ["B"],
    );
    h.ctx.scheduleAutoSave();
    const old = [...h.timers.values()][0];
    h.switchTo("A");
    old();
    await h.ctx.__alekPersistenceQueue;
    assert.equal(h.writes.length, 1);
});

test("in-flight native write freezes A's data and cannot replace A's baseline after A-B-A", async () => {
    const h = legacyHarness(),
        gate = deferred();
    h.ctx.joaDocumentStore.writeBatch = async (folder, jobs) => {
        h.writes.push({ folder, jobs });
        await gate.promise;
    };
    const pending = h.ctx.persistNewDataModel();
    await Promise.resolve();
    h.game().infiniteWorldMap.camera.targetX = 700;
    h.switchTo("B");
    h.switchTo("A");
    h.baseline.set("story", "new-visit");
    gate.resolve();
    await pending;
    assert.equal(h.writes[0].folder, "A");
    assert.equal(h.writes[0].jobs[0].data.infiniteWorldMap.camera.targetX, 1);
    assert.equal(h.baseline.get("story"), "new-visit");
});

test("failed persistence leaves baseline intact and the next queued save can succeed", async () => {
    const h = legacyHarness();
    let attempt = 0;
    h.ctx.joaDocumentStore.writeBatch = async () => {
        if (++attempt === 1) throw Error("disk");
    };
    await assert.rejects(h.ctx.persistNewDataModel(), /disk/);
    assert.equal(h.baseline.size, 0);
    assert.deepEqual(clone(await h.ctx.persistNewDataModel()), ["story"]);
    assert.equal(h.baseline.size, 1);
});

test("late route-cancel completion and old map picker callback do not emit into another session", async () => {
    const h = legacyHarness(),
        gate = deferred();
    h.ctx.joaNormalizeActiveTravelRoutes = (game) => game.infiniteWorldMap.activeTravelRoutes || [];
    h.game().infiniteWorldMap.activeTravelRoutes = [{ key: "pawn:same" }];
    h.ctx.saveToDB = () => gate.promise;
    const pending = h.bridge.cancelJoATravelRoute("pawn:same");
    h.switchTo("B");
    gate.resolve(true);
    await pending;
    assert.equal(h.events.length, 0);
    let choose;
    h.ctx.showCustomImagePicker = (_kind, callback) => {
        choose = callback;
    };
    h.bridge.openJoAMapImagePicker();
    h.switchTo("A");
    choose("old.png");
    assert.equal(h.events.length, 0);
    h.bridge.openJoAMapImagePicker();
    choose("current.png");
    assert.equal(h.events.length, 1);
    assert.equal(h.events[0].detail.adventureSession.generation, h.ctx.joaSession.capture().generation);
});

test("loading suppresses saves/events, and transition failures do not block the next queued transition", async () => {
    const h = legacyHarness(),
        gate = deferred(),
        order = [];
    const first = h.ctx.joaSession.transition(async () => {
        order.push("first");
        h.ctx.joaSession.begin();
        await gate.promise;
        throw Error("load failed");
    });
    const second = h.ctx.joaSession.transition(() => {
        order.push("second");
        h.ctx.joaSession.ready();
    });
    await Promise.resolve();
    assert.equal(await h.ctx.saveToDB(null), false);
    h.ctx.scheduleAutoSave();
    assert.equal(h.timers.size, 0);
    assert.equal(h.ctx.joaSession.emit("test", {}), false);
    assert.deepEqual(order, ["first"]);
    gate.resolve();
    await assert.rejects(first, /load failed/);
    await second;
    assert.deepEqual(order, ["first", "second"]);
    assert.equal(await h.ctx.saveToDB(null), true);
});
