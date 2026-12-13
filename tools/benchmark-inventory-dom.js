"use strict";
const assert = require("node:assert/strict");
const { inventoryHarness } = require("../Alekrythae.App/tests/helpers/inventory");

async function measure(count) {
    const cards = Array.from({ length: count }, (_, index) => ({
        key: `c${index}`,
        name: `Kart ${index}`,
        order: index + 1,
        entityType: "character",
    }));
    const h = await inventoryHarness(cards),
        c = h.controller;
    const render = () => {
        h.resetMetrics();
        const readsBefore = h.reads();
        c.renderInventory();
        const operations = { ...h.metrics, catalogReads: h.reads() - readsBefore };
        h.flushFrames(); // Layout uses simulated dimensions and is excluded from these counts.
        return operations;
    };
    const initial = render(),
        rows = h.rows(),
        unchanged = render();
    cards[Math.floor(count / 2)].name = "Yeni ad";
    const rename = render();
    c.inventorySelected.add("c0");
    const select = render();
    h.rows().forEach((row, index) => assert.equal(row, rows[index]));
    cards.push({ key: "added", name: "Eklenen", order: count + 1 });
    const insert = render();
    cards.pop();
    const remove = render();
    assert.equal(initial.createdRows, count);
    assert.equal(initial.htmlWrites, count);
    assert.deepEqual(unchanged, { catalogReads: 1 });
    assert.deepEqual(rename, { htmlWrites: 1, catalogReads: 1 });
    assert.deepEqual(select, { classes: 1, catalogReads: 1 });
    assert.equal(insert.createdRows, 1);
    assert.equal(insert.insertions, 1);
    assert.deepEqual(remove, { removals: 1, catalogReads: 1 });
    assert.equal(h.rows().length, count);
    h.rows().forEach((row, index) => assert.equal(row, rows[index]));
    return { cards: count, retainedRows: rows.length, initial, unchanged, rename, select, insert, remove };
}

(async () => {
    const results = [];
    for (const count of [1000, 10000]) results.push(await measure(count));
    console.log(
        JSON.stringify(
            {
                recordedAt: new Date().toISOString(),
                node: process.version,
                scope: "Real controller with instrumented DOM adapter; mutation counts, not browser/Core timing or layout.",
                results,
            },
            null,
            2,
        ),
    );
})().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
