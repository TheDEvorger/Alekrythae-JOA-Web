"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const { inventoryHarness } = require("./helpers/inventory");
const event = (extra = {}) => ({ button: 0, preventDefault() {}, stopPropagation() {}, ...extra });
const keys = (h) => h.rows().map((row) => row.dataset.key);

test("unchanged refresh writes no row DOM; one rename preserves every row and another button's focus", async () => {
    const cards = Array.from({ length: 1000 }, (_, i) => ({
        key: `c${i}`,
        name: `Kart ${i}`,
        order: i + 1,
        entityType: "character",
    }));
    const h = await inventoryHarness(cards),
        c = h.controller;
    c.renderInventory();
    const rows = h.rows(),
        track = h.host.firstChild,
        button = rows[9].querySelector(".joa-tree-caret");
    button.focus();
    h.resetMetrics();
    c.renderInventory();
    assert.deepEqual(h.metrics, {});
    cards[3].name = "Yeni <isim>";
    c.renderInventory();
    assert.deepEqual(h.metrics, { htmlWrites: 1 });
    assert.equal(h.host.firstChild, track);
    h.rows().forEach((row, index) => assert.equal(row, rows[index]));
    assert.match(rows[3].innerHTML, /Yeni &lt;isim&gt;/);
    assert.equal(h.sandbox.document.activeElement, button);
    assert.equal(h.frames.size, 1);
    h.host.scrollTop = 120;
    h.host.scrollLeft = 60;
    h.flushFrames();
    assert.equal(h.host.scrollTop, 120);
    assert.equal(h.host.scrollLeft, 60);
});

test("add, remove, reparent and branch toggles preserve surviving rows and selection", async () => {
    const cards = [
        { key: "a", name: "A", order: 1 },
        { key: "b", name: "B", parentKey: "a", order: 2 },
        { key: "c", name: "C", parentKey: "a", order: 3 },
        { key: "d", name: "D", order: 4 },
    ];
    const h = await inventoryHarness(cards),
        c = h.controller;
    c.openNodes.add("a");
    c.renderInventory();
    const [a, b, child, d] = h.rows();
    c.inventorySelected.add("c");
    cards[1].parentKey = "root";
    cards[1].order = 5;
    cards.push({ key: "e", name: "E", order: 6 });
    c.renderInventory();
    assert.deepEqual(keys(h), ["a", "c", "d", "b", "e"]);
    assert.equal(h.rows()[3], b);
    assert.equal(b.style.getPropertyValue("--tree-indent"), "0px");
    a.querySelector(".joa-tree-caret").onclick(event());
    assert.deepEqual(keys(h), ["a", "d", "b", "e"]);
    assert.equal(child.parentNode, null);
    assert(c.inventorySelected.has("c"));
    a.querySelector(".joa-tree-caret").onclick(event());
    assert.deepEqual(keys(h), ["a", "c", "d", "b", "e"]);
    assert(h.rows()[1].classList.contains("selected"));
    cards.splice(
        cards.findIndex((card) => card.key === "b"),
        1,
    );
    c.renderInventory();
    assert.equal(b.parentNode, null);
    assert.equal(h.rows()[0], a);
    assert.equal(h.rows()[2], d);
});

test("Ctrl selection changes only the class and keeps the card's buttons", async () => {
    const h = await inventoryHarness([{ key: "a", entityType: "character" }]),
        c = h.controller;
    c.renderInventory();
    const row = h.rows()[0],
        button = row.querySelector(".joa-tree-caret");
    button.focus();
    h.resetMetrics();
    row.onclick(event({ ctrlKey: true }));
    assert.deepEqual(h.metrics, { classes: 1 });
    assert.equal(h.rows()[0], row);
    assert(row.classList.contains("selected"));
    assert.equal(row.querySelector(".joa-tree-caret"), button);
    assert.equal(h.sandbox.document.activeElement, button);
});



test("transfer mode updates eligibility and callback even when the same card markup is reused", async () => {
    const h = await inventoryHarness([{ key: "a", entityType: "character" }]),
        c = h.controller;
    let chosen;
    c.inventoryPage = true;
    c.close = () => {};
    h.sandbox.__ALEK_ITEM_TRANSFER_TARGET__ = {
        active: true,
        sourceKey: "other",
        accept: () => {
            throw Error("stale");
        },
    };
    c.renderInventory();
    const row = h.rows()[0];
    h.resetMetrics();
    h.sandbox.__ALEK_ITEM_TRANSFER_TARGET__ = {
        active: true,
        sourceKey: "other",
        accept: (key) => {
            chosen = key;
        },
    };
    c.renderInventory();
    assert.deepEqual(h.metrics, {});
    row.onclick(event());
    await Promise.resolve();
    assert.equal(chosen, "a");
    h.sandbox.__ALEK_ITEM_TRANSFER_TARGET__ = {
        active: true,
        sourceKey: "a",
        accept: () => {
            throw Error("source");
        },
    };
    c.renderInventory();
    row.onclick(event());
    assert(row.classList.contains("item-transfer-unavailable"));
    assert.match(h.notices.at(-1), /Kaynak/);
});



module.exports = { event };
