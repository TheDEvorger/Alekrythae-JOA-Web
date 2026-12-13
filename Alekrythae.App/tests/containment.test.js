"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
require("../modules/world-state/containment/placement.js");
require("../modules/world-state/containment/legacy-adapter.js");
require("../modules/world-state/journey/rollback.js");
const rules = globalThis.AlekrythaeContainment;

function fixture({onCommit = () => {}} = {}) {
    let serial = 0, saveResult = true;
    const records = ["A", "B", "C"].map(id => ({key: `character:${id}`, type: "character",
        entity: {id, containerKey: "root"}}));
    const game = {joaTravelGroups: [], infiniteWorldMap: {entities: records.map((record, index) => ({
        key: `pawn:${record.entity.id}`, id: record.entity.id, type: "joa-entity", sourceEntityKey: record.key,
        x: index * 100000, z: index * 200000, layerKey: "surface"
    })), activeTravelRoutes: [{key: "pawn:A"}], controlledEntityKey: "pawn:A"}};
    const adapter = globalThis.AlekrythaeContainmentAdapter.create({
        records: () => records, parentOf: entity => entity.containerKey,
        setParent: (entity, type, key) => { entity.containerKey = key; return true; },
        getMap: () => game.infiniteWorldMap, makeId: () => `new-${++serial}`,
        rebuildMembers() {}, commitGroups: onCommit, save: async () => saveResult
    });
    return {game, records, adapter, failSave: () => { saveResult = false; }};
}

test("distant character enters, carrier moves, exit uses its current position", async () => {
    const {game, records, adapter} = fixture();
    assert.equal((await adapter.execute(game, "character:A", "character:B")).ok, true);
    assert.equal(records[0].entity.containerKey, "character:B");
    assert.equal(game.infiniteWorldMap.entities.length, 2);
    assert.equal(game.infiniteWorldMap.activeTravelRoutes.length, 0);
    assert.equal(game.infiniteWorldMap.controlledEntityKey, "");
    const carrier = game.infiniteWorldMap.entities.find(item => item.sourceEntityKey === "character:B");
    carrier.x = -5000; carrier.z = 7000; carrier.layerKey = "sky";
    const exit = await adapter.execute(game, "character:A", "root");
    assert.equal(exit.ok, true);
    assert.equal(exit.entity.layerKey, "sky");
    const distance = Math.hypot(exit.entity.x + 5000, exit.entity.z - 7000);
    assert(distance >= 1.1 && distance < 5);
    assert.equal(records[0].entity.containerKey, "root");
});

test("nested containers resolve the visible outer carrier", async () => {
    const {game, adapter} = fixture();
    await adapter.execute(game, "character:A", "character:B");
    await adapter.execute(game, "character:B", "character:C");
    const result = await adapter.execute(game, "character:A", "root");
    assert(result.ok);
    assert(Math.hypot(result.entity.x - 200000, result.entity.z - 400000) < 5);
    assert.equal((await adapter.execute(game, "character:C", "character:B")).ok, false);
});

test("failed persistence restores parent, pawn, route and control", async () => {
    const f = fixture();
    const before = structuredClone({game: f.game, records: f.records});
    f.failSave();
    assert.equal((await f.adapter.execute(f.game, "character:A", "character:B")).ok, false);
    assert.deepEqual(f.records, before.records);
    assert.deepEqual(f.game.infiniteWorldMap.entities, before.game.infiniteWorldMap.entities);
    assert.deepEqual(f.game.infiniteWorldMap.activeTravelRoutes, before.game.infiniteWorldMap.activeTravelRoutes);
    assert.equal(f.game.infiniteWorldMap.controlledEntityKey, "pawn:A");
});

test("explicit placement detaches only after valid placement and leaves one pawn", async () => {
    const {game, records, adapter} = fixture();
    await adapter.execute(game, "character:A", "character:B");
    assert.equal((await adapter.execute(game, "character:A", "root", 1,
        {point: {x: Infinity, z: 0, layerKey: "surface"}})).ok, false);
    assert.equal(records[0].entity.containerKey, "character:B");
    const result = await adapter.execute(game, "character:A", "root", 1,
        {point: {x: 42, z: 84, layerKey: "cosmic"}});
    assert(result.ok);
    assert.equal(result.entity.x, 42);
    assert.equal(records[0].entity.containerKey, "root");
    assert.equal(game.infiniteWorldMap.entities.filter(item => item.sourceEntityKey === "character:A").length, 1);
});

test("unplaced carrier and pinned pawn cannot leave a partial transition", async () => {
    const f = fixture();
    f.game.infiniteWorldMap.entities[0].pinned = true;
    assert.equal((await f.adapter.execute(f.game, "character:A", "character:B")).ok, false);
    f.game.infiniteWorldMap.entities[0].pinned = false;
    await f.adapter.execute(f.game, "character:A", "character:B");
    f.game.infiniteWorldMap.entities = [];
    assert.equal((await f.adapter.execute(f.game, "character:A", "root")).ok, false);
    assert.equal(f.records[0].entity.containerKey, "character:B");
});

test("inventory root reparenting works without a placed carrier and creates no phantom pawn", async () => {
    const f = fixture();
    await f.adapter.execute(f.game, "character:A", "character:B");
    f.game.infiniteWorldMap.entities = [];
    const result = await f.adapter.execute(f.game, "character:A", "root", -1, {allowUnplacedRoot: true});
    assert.equal(result.ok, true);
    assert.equal(f.records[0].entity.containerKey, "root");
    assert.equal(f.game.infiniteWorldMap.entities.length, 0);
    assert.equal(result.entity, null);
});

test("group and location exits respect pawn radii and occupied points", () => {
    const carrier = {key: "group:g", parentKey: "root", diameter: 3,
        position: {x: 10, z: 20, layerKey: "underground"}};
    const child = {key: "location:l", parentKey: carrier.key, diameter: 5};
    const nodes = [carrier, child];
    const first = rules.planMove(nodes, child.key);
    assert(first.ok);
    assert(Math.hypot(first.position.x - 10, first.position.z - 20) >= 4.1);
    nodes.push({key: "character:blocker", parentKey: "root", diameter: 1, position: first.position});
    const second = rules.planMove(nodes, child.key);
    assert(second.ok);
    assert(Math.hypot(second.position.x - first.position.x, second.position.z - first.position.z) >= 3.1);
    assert.equal(rules.planMove(nodes, child.key, "root", {canPlace: () => false}).ok, false);
});

test("failed travel arrival restores containment, time and character resources together", async () => {
    const f = fixture(), calendar = {selectedDay: 1};
    f.game.time = {day: 1, hour: 8};
    f.game.timeLedger = [];
    f.records[0].entity.stamina = {current: 50};
    const before = structuredClone({game: f.game, records: f.records, calendar});
    f.failSave();
    const result = await f.adapter.run(f.game, () => {
        f.game.time.hour = 9;
        f.game.timeLedger.push({reason: "travel"});
        calendar.selectedDay = 2;
        f.records[0].entity.stamina.current = 42;
        return f.adapter.move(f.game, "character:A", "character:B");
    }, () => globalThis.AlekrythaeJourneyRollback.capture(f.game, calendar, f.records));
    assert.equal(result.ok, false);
    assert.deepEqual(f.game, before.game);
    assert.deepEqual(f.records, before.records);
    assert.deepEqual(calendar, before.calendar);
});

test("legacy contained pawns and nested-group routes are pruned on reload", () => {
    const f = fixture(), map = f.game.infiniteWorldMap;
    f.records[0].entity.containerKey = "character:B";
    f.game.joaTravelGroups.push({id: "g", parentKey: "character:B", x: 99, z: 99, layerKey: "sky"});
    map.activeTravelRoutes.push({key: "group:g"});
    f.adapter.prune(f.game, map);
    assert.equal(map.entities.length, 2);
    assert.equal(map.activeTravelRoutes.length, 0);
    assert.equal(map.controlledEntityKey, "");
});

test("a notification error after commit cannot roll back durable containment", async () => {
    const f = fixture({onCommit: (game, reason) => {
        if (reason === "container-moved") throw new Error("UI notification failed");
    }});
    const result = await f.adapter.execute(f.game, "character:A", "character:B");
    assert.equal(result.ok, true);
    assert.equal(f.records[0].entity.containerKey, "character:B");
    assert.equal(f.game.infiniteWorldMap.entities.length, 2);
    assert.equal(result.notificationError, "UI notification failed");
});
