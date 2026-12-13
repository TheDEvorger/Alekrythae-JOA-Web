"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const { createMevcudatController } = require("./helpers/mevcudat-controller");

const keyEvent = (key, extra = {}) => ({ key, preventDefault() {}, stopPropagation() {}, target: { matches: () => false }, ...extra });

test("M creates a Mekân card and C a Taşıt card, each drawn once its save completes", async () => {
    const calls = [], h = await createMevcudatController({ createJoAMekan: async (options) => { calls.push(options); return {}; } });
    const c = h.controller;
    let renders = 0;
    c.renderInventory = () => renders++;
    c.onKeyDown(keyEvent("m"));
    c.onKeyDown(keyEvent("C"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(calls.map((options) => ({ ...options })), [{ vehicle: false }, { vehicle: true }]);
    assert.equal(renders, 2);
});

test("M and C ignore modifiers, repeats and text fields", async () => {
    const calls = [], h = await createMevcudatController({ createJoAMekan: async (options) => calls.push(options) });
    h.controller.renderInventory = () => {};
    for (const key of ["m", "c"])
        for (const extra of [{ ctrlKey: true }, { altKey: true }, { shiftKey: true }, { metaKey: true }, { repeat: true },
            { target: { matches: () => true } }]) h.controller.onKeyDown(keyEvent(key, extra));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(calls.length, 0);
});

test("focus moving inside the page keeps a drag; the window losing focus cancels it", async () => {
    const h = await createMevcudatController(), c = h.controller, listeners = {};
    c.overlay.querySelector = () => ({ addEventListener() {} });
    h.sandbox.addEventListener = (type, handler) => (listeners[type] = handler);
    c.bind();
    let cancelled = 0;
    c.cancelInventoryPointerDrag = () => cancelled++;
    listeners.blur({ target: { tagName: "BUTTON" } });
    assert.equal(cancelled, 0);
    listeners.blur({ target: vm.runInContext("window", h.context) });
    assert.equal(cancelled, 1);
});

test("at a table, G and disbanding a travel group ask for permission before changing anything", async () => {
    const calls = [], asked = [];
    const h = await createMevcudatController({
        createJoATravelGroup: async () => calls.push("create"),
        removeJoATravelGroup: () => calls.push("remove"),
        listJoAInventoryEntities: () => [{ key: "group:g1", isTravelGroup: true, groupId: "g1", parentKey: "root" }],
    });
    h.sandbox.__alekTableAccess = { allow: (action) => (asked.push(action), false) };
    h.controller.onKeyDown(keyEvent("g"));
    assert.equal(await h.controller.disbandTravelGroup({ groupId: "g1" }), false);
    assert.deepEqual(asked, ["group", "group"]);
    assert.deepEqual(calls, []);
});
