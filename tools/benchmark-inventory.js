"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const os = require("node:os");
const { performance } = require("node:perf_hooks");
const context = vm.createContext({ window: {} });
vm.runInContext(
    fs.readFileSync(path.resolve(__dirname, "../Alekrythae.App/modules/mevcudat/tree/projection.js"), "utf8"),
    context,
);
const treeAPI = context.window.AlekrythaeInventoryTree;
const compare = (a, b) =>
    Number(a.order) - Number(b.order) || String(a.name || "").localeCompare(String(b.name || ""), "tr");

function fixture(count) {
    const names = ["İpek", "Işık", "Çağrı", "Öykü", "Ümit", "Şule"];
    const source = Array.from({ length: count }, (_, index) => ({
        key: index % 10 ? `character:${index}` : `group:${index / 10}`,
        parentKey: index % 10 ? `group:${Math.floor(index / 10)}` : "root",
        name: `${names[index % names.length]} ${index}`,
        isTravelGroup: index % 10 === 0,
        order: (index * 7) % 97,
    }));
    const entities = source.map((item) => ({ key: `pawn:${item.key}`, sourceEntityKey: item.key })).reverse();
    const routes = entities
        .filter((_, index) => index % 4 === 0)
        .map((entity) => ({
            key: entity.key,
            path: [
                { x: 0, z: 0 },
                { x: 10, z: 0 },
            ],
        }));
    return { source, entities, routes, openNodes: new Set(source.map((item) => item.key)) };
}
const activeRoutes = (routes) =>
    routes.filter(
        (route) =>
            route &&
            route.key &&
            Array.isArray(route.path) &&
            route.path.length &&
            (route.path.length > 1 || route.entryBlocked === true),
    );
const row = (item, depth, pawn, running) => [
    item.key,
    item.name,
    item.parentKey,
    item.order,
    item.isCard,
    item.hasSheet,
    item.childrenCount,
    depth,
    pawn?.key || "",
    !!running,
];

// Frozen pre-index preparation from the R216 controller. This excludes DOM,
// bridge reads, group expansion bookkeeping and native Core/WebView2 timings.
function legacy({ source, entities, routes, openNodes }) {
    const projected = source.map((item) => ({ ...item }));
    const baseKeys = new Set(projected.filter((item) => !item.isTravelGroup).map((item) => String(item.key || "")));
    const groupKeys = new Set(projected.filter((item) => item.isTravelGroup).map((item) => String(item.key || "")));
    const records = projected.map((item, index) => {
        const raw = String(item.parentKey || "root");
        return {
            ...item,
            parentKey: raw === "root" || baseKeys.has(raw) || groupKeys.has(raw) ? raw : "root",
            order: Number(item.order) || index,
            isCard: true,
            hasSheet: item.isTravelGroup ? false : item.hasSheet !== false,
        };
    });
    const counts = new Map();
    for (const item of records) counts.set(item.parentKey, (counts.get(item.parentKey) || 0) + 1);
    for (const item of records) item.childrenCount = counts.get(String(item.key || "")) || 0;
    records.sort(compare);
    const children = new Map();
    for (const item of records) {
        if (!children.has(item.parentKey)) children.set(item.parentKey, []);
        children.get(item.parentKey).push(item);
    }
    for (const list of children.values()) list.sort(compare);
    const rows = [];
    const draw = (parent, depth) => {
        for (const item of children.get(parent) || []) {
            const pawn = entities.find((entity) => String(entity.sourceEntityKey || entity.key) === String(item.key));
            const running = pawn && activeRoutes(routes).some((route) => String(route.key) === String(pawn.key));
            rows.push(row(item, depth, pawn, running));
            if ((children.get(item.key) || []).length && openNodes.has(item.key)) draw(item.key, depth + 1);
        }
    };
    draw("root", 0);
    return rows;
}

function indexed({ source, entities, routes, openNodes }) {
    const tree = treeAPI.create(source),
        presence = treeAPI.mapPresence(entities, [], activeRoutes(routes)),
        rows = [];
    for (const { item, depth } of tree.visible(openNodes)) {
        const pawn = presence.bySource.get(String(item.key));
        rows.push(row(item, depth, pawn, pawn && presence.running.has(String(pawn.key))));
    }
    return rows;
}

function measure(fn, input) {
    const start = performance.now(),
        rows = fn(input);
    return { ms: performance.now() - start, rows };
}
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const rounded = (value) => Number(value.toFixed(3));
const results = [];
for (const count of [1000, 10000]) {
    const input = fixture(count),
        expected = legacy(input);
    assert.deepEqual(indexed(input), expected); // Warm both paths before timing.
    const before = [],
        after = [];
    for (let repeat = 0; repeat < 3; repeat++) {
        const old = measure(legacy, input),
            current = measure(indexed, input);
        assert.deepEqual(current.rows, old.rows);
        before.push(old.ms);
        after.push(current.ms);
    }
    results.push({
        cards: count,
        equivalentRows: expected.length,
        legacyMs: before.map(rounded),
        indexedMs: after.map(rounded),
        legacyMedianMs: rounded(median(before)),
        indexedMedianMs: rounded(median(after)),
    });
}
console.log(
    JSON.stringify(
        {
            recordedAt: new Date().toISOString(),
            node: process.version,
            platform: process.platform,
            cpu: os.cpus()[0]?.model,
            scope: "Card projection and fully expanded row metadata only; excludes DOM and native Core/WebView2.",
            results,
        },
        null,
        2,
    ),
);
