"use strict";
const assert = require("node:assert/strict");
const os = require("node:os");
const { performance } = require("node:perf_hooks");
const { catalogHarness, catalogFixture } = require("../Alekrythae.App/tests/helpers/inventory-catalog");
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const rounded = (value) => Number(value.toFixed(3));

function measure(harness) {
    harness.resetCounters();
    const started = performance.now();
    const cards = harness.bridge.listJoAInventoryEntities();
    return { cards, ms: performance.now() - started, reads: { ...harness.counters } };
}

const results = [];
for (const count of [1000, 10000]) {
    const fixture = catalogFixture(count);
    const legacy = catalogHarness({ ...structuredClone(fixture), legacy: true });
    const indexed = catalogHarness(structuredClone(fixture));
    assert.deepEqual(indexed.bridge.listJoAInventoryEntities(), legacy.bridge.listJoAInventoryEntities());
    const before = [],
        after = [];
    let old, current;
    for (let repeat = 0; repeat < 3; repeat++) {
        old = measure(legacy);
        current = measure(indexed);
        assert.deepEqual(current.cards, old.cards);
        before.push(old.ms);
        after.push(current.ms);
        console.error(`${count} records, sample ${repeat + 1}: ${rounded(old.ms)} ms -> ${rounded(current.ms)} ms`);
    }
    results.push({
        records: count,
        groups: fixture.groups.length,
        equivalentCards: current.cards.length,
        legacyMs: before.map(rounded),
        indexedMs: after.map(rounded),
        legacyMedianMs: rounded(median(before)),
        indexedMedianMs: rounded(median(after)),
        legacyReads: old.reads,
        indexedReads: current.reads,
    });
}
console.log(
    JSON.stringify(
        {
            recordedAt: new Date().toISOString(),
            node: process.version,
            platform: process.platform,
            cpu: os.cpus()[0]?.model,
            scope: "Actual bridge/payload/catalog code; upstream record, game, map and resource operations are test adapters. No native DB or DOM timing.",
            results,
        },
        null,
        2,
    ),
);
