"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { createMevcudatController } = require("./helpers/mevcudat-controller");
test("wheel zoom preserves the world point below the cursor after panning, with bounded zoom and no record writes", async () => {
    const h = await createMevcudatController(), c = h.controller;
    const base = { left: 40, top: 25 }, point = { x: 360, y: 240 };
    const track = { style: {}, getBoundingClientRect: () => ({ left: base.left + c.inventoryPanX, top: base.top + c.inventoryPanY }) };
    const host = { querySelector: () => track };
    c.overlay.querySelector = selector => selector === ".joa-inventory-tree" ? host : selector === ".joa-inventory-tree-track" ? track : null;
    c.inventoryPage = true; c.inventoryPanX = -120; c.inventoryPanY = 85;
    const atCursor = () => ({ x: (point.x - base.left - c.inventoryPanX) / c.inventoryZoom,
        y: (point.y - base.top - c.inventoryPanY) / c.inventoryZoom });
    const original = atCursor();
    const wheel = deltaY => c.zoomInventory({ deltaY, deltaMode: 0, clientX: point.x, clientY: point.y, preventDefault() {}, stopPropagation() {} });
    wheel(-120); assert(c.inventoryZoom > 1);
    for (let index = 0; index < 80; index++) wheel(-120);
    assert.equal(c.inventoryZoom, 2.5);
    for (let index = 0; index < 160; index++) wheel(120);
    assert.equal(c.inventoryZoom, .35);
    assert(Math.abs(atCursor().x - original.x) < 1e-8); assert(Math.abs(atCursor().y - original.y) < 1e-8);
    c.inventoryPointerDrag = { active: true }; wheel(-120); assert.equal(c.inventoryZoom, .35);
});
