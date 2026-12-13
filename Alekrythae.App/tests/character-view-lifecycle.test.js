"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
require("../modules/character-sheet/view-lifecycle.js");

test("leaving a character tab releases its keyboard handlers, pending inventory and animation", () => {
    const released = [];
    const before = {};
    const host = {
        __alekSheetViewVisit: before,
        __hybridRaceCleanup: () => released.push("keyboard"),
        __alekInventorySessionCleanup: () => released.push("inventory"),
        querySelectorAll: () => [{ __alekDisposeRenderer: () => released.push("canvas") }],
    };
    globalThis.AlekrythaeCharacterViewLifecycle.dispose(host);
    assert.deepEqual(released, ["keyboard", "inventory", "canvas"]);
    assert.notEqual(host.__alekSheetViewVisit, before);
    globalThis.AlekrythaeCharacterViewLifecycle.dispose(host);
    assert.equal(released.filter((item) => item === "keyboard").length, 1);
    assert.equal(released.filter((item) => item === "inventory").length, 1);
});
