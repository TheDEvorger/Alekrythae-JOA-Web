"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const { inventoryHarness } = require("./helpers/inventory");
const event = (extra = {}) => ({ button: 0, preventDefault() {}, stopPropagation() {}, ...extra });

test("live drag retains pointer capture through a reorder; deleting its card clears drag and ghost", async () => {
    const cards = ["a", "b", "c"].map((key, i) => ({ key, name: key, order: i + 1 }));
    const h = await inventoryHarness(cards),
        c = h.controller;
    c.renderInventory();
    const row = h.rows()[1];
    c.inventoryHitTest = () => ({});
    row.onpointerdown(event({ pointerId: 7, clientX: 0, clientY: 0 }));
    c.updateInventoryPointerDrag(event({ pointerId: 7, clientX: 15, clientY: 15 }));
    const drag = c.inventoryPointerDrag,
        ghost = c.inventoryDragGhost;
    assert(row.hasPointerCapture(7));
    cards[1].order = -1;
    cards[2].name = "Changed";
    c.renderInventory();
    assert.equal(h.rows()[0], row);
    assert.equal(c.inventoryPointerDrag, drag);
    assert.equal(c.inventoryDragGhost, ghost);
    assert(row.hasPointerCapture(7));
    assert(row.classList.contains("dragging"));
    cards[1].order = 5;
    c.renderInventory();
    assert.equal(h.rows()[2], row);
    assert(row.hasPointerCapture(7));
    cards.splice(1, 1);
    c.renderInventory();
    assert.equal(c.inventoryPointerDrag, null);
    assert.equal(c.inventoryDragGhost, null);
    assert.equal(c.inventoryDragKey, "");
    assert.equal(ghost.parentNode, null);
    assert(!row.hasPointerCapture(7));
    assert(!h.sandbox.document.documentElement.classList.contains("joa-inventory-pointer-dragging"));
});

test("fallback reorder restores focus in a surviving row without replacing its button", async () => {
    const cards = ["a", "b", "c"].map((key, i) => ({ key, order: i + 1, entityType: "character" }));
    const h = await inventoryHarness(cards),
        c = h.controller;
    c.renderInventory();
    const row = h.rows()[0],
        button = row.querySelector(".joa-tree-caret");
    button.focus();
    cards[0].order = 5;
    c.renderInventory();
    assert.equal(h.rows()[2], row);
    assert.equal(h.sandbox.document.activeElement, button);
});

test("same-key adventure switch replaces its view and invalidates an already dequeued old frame", async () => {
    const cards = [{ key: "a", name: "A" }];
    const h = await inventoryHarness(cards),
        c = h.controller;
    c.state.adventureId = "first";
    c.renderInventory();
    const row = h.rows()[0],
        view = c.inventoryView,
        oldFrame = [...h.frames.values()][0];
    c.state.adventureId = "second";
    cards[0] = { key: "a", name: "New adventure" };
    c.renderInventory();
    assert.notEqual(c.inventoryView, view);
    assert.notEqual(h.rows()[0], row);
    h.resetMetrics();
    oldFrame();
    assert.deepEqual(h.metrics, {});
    assert.equal(h.frames.size, 1);
    const staleFrame = [...h.frames.values()][0];
    c.state.adventureId = "third";
    staleFrame();
    assert.deepEqual(h.metrics, {});
});

test("close cancels queued layout and a new host receives fresh rows", async () => {
    const h = await inventoryHarness([{ key: "a" }]),
        c = h.controller;
    c.renderInventory();
    const row = h.rows()[0],
        oldFrame = [...h.frames.values()][0];
    c.close({ save: false });
    assert.equal(c.inventoryView, null);
    assert.equal(h.frames.size, 0);
    h.resetMetrics();
    oldFrame();
    assert.deepEqual(h.metrics, {});
    const host = h.sandbox.document.createElement("section");
    c.overlay = { querySelector: () => host };
    c.renderInventory();
    assert.notEqual(host.firstChild.firstChild, row);
});

test("Mevcudat pan and zoom survive repeated refresh without forcing layout or width writes", async () => {
    const h = await inventoryHarness([{ key: "a" }]),
        c = h.controller;
    c.inventoryPage = true;
    c.inventoryPanX = -50;
    c.inventoryPanY = -90;
    c.inventoryZoom = 1.5;
    c.renderInventory();
    const track = h.host.firstChild;
    h.flushFrames();
    assert.equal(track.style.transform, "translate(-50px,-90px) scale(1.5)");
    let measured = 0;
    Object.defineProperty(track, "scrollWidth", {
        get() {
            measured++;
            return track.style.getPropertyValue("width") ? 900 : 430;
        },
    });
    for (let i = 0; i < 3; i++) c.renderInventory();
    assert.equal(h.frames.size, 1);
    h.flushFrames();
    assert.equal(track.style.getPropertyValue("width"), "");
    assert.equal(track.style.transform, "translate(-50px,-90px) scale(1.5)");
    assert.equal(measured, 0); // CSS owns intrinsic sizing, including shrinking after a shorter name.
});

test("empty state is stable, its create action works, and it is removed when cards arrive", async () => {
    const cards = [],
        h = await inventoryHarness(cards),
        c = h.controller;
    let created = 0;
    c.createVarlik = () => created++;
    c.renderInventory();
    const empty = h.rows()[0];
    h.resetMetrics();
    c.renderInventory();
    assert.deepEqual(h.metrics, {});
    assert.match(empty.innerHTML, /Henüz kart yok.*K: Karakter · M: Mekân · C: Taşıt/);
    empty.querySelector("button").onclick();
    assert.equal(created, 1);
    cards.push({ key: "a" });
    c.renderInventory();
    assert.equal(empty.parentNode, null);
    assert.equal(h.rows()[0].dataset.key, "a");
    cards.length = 0;
    c.renderInventory();
    assert.equal(h.rows().length, 1);
    assert.equal(h.rows()[0].className, "joa-inventory-empty");
});
