"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const { loadInventoryTree, inventoryHarness, plain } = require("./helpers/inventory");
const treeAPI = loadInventoryTree();

test("inventory projection preserves source data, ordering, orphan repair and card semantics", () => {
    const source = [
        { key: "group:g", isTravelGroup: true, name: "Grup", order: 1, unknown: { keep: true } },
        { key: "a", parentKey: "group:g", name: "İpek", order: 2 },
        { key: "b", parentKey: "group:g", name: "Işık", order: 2, hasSheet: false },
        { key: "orphan", parentKey: "missing", name: "Yetim", order: 3 },
    ];
    const before = plain(source),
        tree = treeAPI.create(source);
    assert.deepEqual(plain(source), before);
    assert.deepEqual(plain(tree.records.map((item) => item.key)), ["group:g", "b", "a", "orphan"]);
    assert.equal(tree.byKey.get("orphan").parentKey, "root");
    assert.equal(tree.byKey.get("group:g").childrenCount, 2);
    assert.equal(tree.byKey.get("group:g").hasSheet, false);
    assert.equal(tree.byKey.get("b").hasSheet, false);
    assert.equal(tree.byKey.get("a").isCard, true);
    assert.deepEqual(plain(tree.byKey.get("group:g").unknown), { keep: true });
    assert.equal(tree.groupKeys.has("group:g"), true);
    tree.byKey.get("a").parentKey = "root";
    assert.deepEqual(plain(source), before);
});

test("open branches retain depth-first order while collapsed and disconnected cyclic branches stay hidden", () => {
    const tree = treeAPI.create([
        { key: "a", order: 1 },
        { key: "b", parentKey: "a", order: 2 },
        { key: "c", parentKey: "b", order: 3 },
        { key: "d", order: 4 },
        { key: "x", parentKey: "y" },
        { key: "y", parentKey: "x" },
    ]);
    const rows = (open) => Array.from(tree.visible(new Set(open)), ({ item, depth }) => [item.key, depth]);
    assert.deepEqual(rows([]), [
        ["a", 0],
        ["d", 0],
    ]);
    assert.deepEqual(rows(["a"]), [
        ["a", 0],
        ["b", 1],
        ["d", 0],
    ]);
    assert.deepEqual(rows(["a", "b"]), [
        ["a", 0],
        ["b", 1],
        ["c", 2],
        ["d", 0],
    ]);
    assert.deepEqual(plain(tree.descendants("x").map((item) => item.key)), ["y"]);
    assert.equal(tree.wouldCycle("a", "c"), true);
    assert.equal(tree.wouldCycle("d", "x"), true);
    assert.equal(tree.wouldCycle("a", "missing"), false);
});

test("ten thousand nested cards traverse without recursive stack overflow or a false 512-level cycle", () => {
    const source = Array.from({ length: 10000 }, (_, index) => ({
        key: `c${index}`,
        parentKey: index ? `c${index - 1}` : "root",
        order: index + 1,
    }));
    const tree = treeAPI.create(source),
        rows = Array.from(tree.visible(new Set(source.map((item) => item.key))));
    assert.equal(rows.length, 10000);
    assert.equal(rows.at(-1).depth, 9999);
    assert.equal(tree.descendants("c0").length, 9999);
    assert.equal(tree.wouldCycle("outside", "c9999"), false);
    assert.equal(tree.wouldCycle("c0", "c9999"), true);
});

test("pawn index preserves visible-layer and first-match priority and detects travel by pawn key", () => {
    const first = { key: "pawn:a", sourceEntityKey: "a" },
        duplicate = { key: "other:a", sourceEntityKey: "a" };
    const remote = { key: "pawn:b", sourceEntityKey: "b" },
        group = { key: "group:g" };
    const presence = treeAPI.mapPresence([first, duplicate, group], [duplicate, remote], [{ key: "pawn:a" }]);
    assert.equal(presence.bySource.get("a"), first);
    assert.equal(presence.bySource.get("b"), remote);
    assert.equal(presence.bySource.get("group:g"), group);
    assert.equal(presence.running.has(presence.bySource.get("a").key), true);
    assert.equal(presence.running.has("a"), false);
});

test("BASIC inventory reads one snapshot without scanning saved map pawns or routes", async () => {
    const cards = Array.from({ length: 1000 }, (_, index) => ({
        key: `c${index}`,
        name: `Kart ${index}`,
        order: index + 1,
    }));
    const h = await inventoryHarness(cards),
        c = h.controller;
    const entities = cards.map((item) => ({ key: `pawn:${item.key}`, sourceEntityKey: item.key }));
    let sourceReads = 0,
        routeReads = 0;
    for (const entity of entities) {
        const key = entity.sourceEntityKey;
        Object.defineProperty(entity, "sourceEntityKey", {
            get() {
                sourceReads++;
                return key;
            },
        });
    }
    c.entities = entities;
    c.activeTravelRoutes = () => {
        routeReads++;
        return [{ key: "pawn:c0" }];
    };
    c.renderInventory();
    assert.equal(h.reads(), 1);
    assert.equal(sourceReads, 0);
    assert.equal(routeReads, 0);
    assert.equal(h.rows().length, 1000);
    assert.doesNotMatch(h.rows()[0].innerHTML, /Yolda/);
    assert.doesNotMatch(h.rows()[1].innerHTML, /Haritadan/);
    h.flushFrames();
    assert.equal(h.host.scrollTop, 12);
    assert.equal(h.host.scrollLeft, 8);
});

test("group expansion, transfer selection and same-key adventure refresh use the new canonical projection", async () => {
    const cards = [
        { key: "group:g", isTravelGroup: true, groupId: "g", name: "Grup" },
        { key: "a", parentKey: "group:g", name: "A", entityType: "character" },
    ];
    const h = await inventoryHarness(cards),
        c = h.controller;
    c.renderInventory();
    assert(c.openNodes.has("group:g"));
    assert.deepEqual(
        h.rows().map((row) => row.dataset.key),
        ["group:g", "a"],
    );
    c.openNodes.delete("group:g");
    c.renderInventory();
    assert.deepEqual(
        h.rows().map((row) => row.dataset.key),
        ["group:g"],
    );
    cards.push({ key: "b", parentKey: "group:g", name: "B" });
    c.renderInventory();
    assert(c.openNodes.has("group:g"));
    let selected;
    c.inventoryPage = true;
    h.sandbox.__ALEK_ITEM_TRANSFER_TARGET__ = {
        active: true,
        sourceKey: "other",
        accept: (key) => {
            selected = key;
        },
    };
    c.close = () => {};
    c.renderInventory();
    h.rows()[1].onclick({ stopPropagation() {} });
    await Promise.resolve();
    assert.equal(selected, "a");
    cards.splice(0, cards.length, { key: "a", name: "Yeni macera", parentKey: "root" });
    c.state.adventureId = "new-adventure";
    c.renderInventory();
    assert(!c.openNodes.has("group:g"));
    assert.equal(h.rows().length, 1);
    assert.match(h.rows()[0].innerHTML, /Yeni macera/);
});
