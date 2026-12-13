"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "../legacy/legacy-app.js"), "utf8");
const start = source.indexOf("const moveJourneySelectionTo =");
const end = source.indexOf("const enterJourneyContainer=", start);
assert(start >= 0 && end > start);

function fixture(changeSession) {
    const owner = {},
        game = {},
        calls = [],
        records = new Map();
    for (const id of ["A", "B"])
        records.set(`mount:${id}`, {
            key: `mount:${id}`,
            type: "mount",
            entity: { containerKey: "location:inn" },
        });
    let current = true;
    const context = {
        preserveAlekScrollDuring: (task) => task(),
        normalizedContainerKey: (key) => key,
        normalizeGameRuntime: () => game,
        joaTravelGroupForKey: () => null,
        entityFromSpatialKey: (key) => records.get(key),
        entityContainerKey: (entity) => entity.containerKey,
        journeySelected: new Set(),
        joaSession: { capture: () => owner, isCurrent: () => current, emit: () => {} },
        joaContainment: {
            execute: () => {
                throw new Error("Mount must use the generic transaction");
            },
            reparentRecord: async (...args) => {
                calls.push(args);
                if (changeSession) current = false;
                return { ok: true };
            },
        },
        scheduleAutoSave: () => {},
        containerLabel: (key) => key,
    };
    vm.runInNewContext(source.slice(start, end) + "\nthis.move = moveJourneySelectionTo;", context);
    return { context, calls, game };
}

test("legacy card selection routes mount transfers through the durable generic transaction", async () => {
    const f = fixture(false);
    const result = await f.context.move("root", {
        render: false,
        clearSelection: false,
        notice: false,
        keys: ["mount:A", "mount:B"],
    });
    assert.equal(result, 2);
    assert.equal(f.calls.length, 2);
    assert.equal(f.calls[0][0], f.game);
    assert.equal(f.calls[0][1], "mount:A");
    assert.equal(f.calls[0][2], "root");
    assert.equal(f.calls[0][4], "mount");
});

test("a session change after a legacy transfer stops later selected moves and UI publication", async () => {
    const f = fixture(true);
    await f.context.move("root", { render: false, clearSelection: false, notice: false, keys: ["mount:A", "mount:B"] });
    assert.equal(f.calls.length, 1);
});
