"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
require("../modules/world-state/containment/placement.js");
require("../modules/world-state/containment/legacy-adapter.js");

test("failed generic container saves restore mount ownership, order and section", async () => {
    const entity = { containerKey: "location:inn", containerSection: "mount", joaOrder: 4 };
    const game = { infiniteWorldMap: { entities: [], activeTravelRoutes: [] }, joaTravelGroups: [] };
    let saved = false;
    const adapter = globalThis.AlekrythaeContainmentAdapter.create({
        records: () => [{ key: "mount:horse", type: "mount", entity }],
        parentOf: (value) => value.containerKey,
        setParent(value, _type, key, { sectionId }) {
            value.containerKey = key;
            value.containerSection = sectionId;
            return true;
        },
        getMap: () => game.infiniteWorldMap,
        rebuildMembers() {},
        commitGroups() {},
        save: async () => saved,
    });
    const before = structuredClone(entity);
    assert.equal((await adapter.reparentRecord(game, "mount:horse", "root", 9, "mount")).ok, false);
    assert.deepEqual(entity, before);
    saved = true;
    assert.equal((await adapter.reparentRecord(game, "mount:horse", "root", 9, "mount")).ok, true);
    assert.equal(entity.containerKey, "root");
    assert.equal(entity.joaOrder, 9);
});
