"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const { createMevcudatController } = require("./helpers/mevcudat-controller");

// A minimal canonical store: cards with parent keys, travel groups as group:<id> containers.
function store(cards, { refuseParent = false } = {}) {
    const log = [];
    let next = 1;
    const bridge = {
        listJoAInventoryEntities: () => cards.map((card) => ({ ...card })),
        createJoATravelGroup(input) {
            const id = `g${next}`, number = next++;
            log.push(["create", input.placedOnMap]);
            cards.push({ key: `group:${id}`, name: `Seyahat Grubu ${number} - 0 Kişi`, parentKey: "root", isTravelGroup: true,
                isContainer: true, groupId: id, order: input.order });
            return { id, groupNumber: number };
        },
        async moveJoAInventoryNode(key, target) {
            log.push(["move", key, target]);
            if (refuseParent && key.startsWith("group:") && target !== "root") return false;
            const card = cards.find((item) => item.key === key);
            if (!card) return false;
            card.parentKey = target;
            return true;
        },
        removeJoATravelGroup(id) {
            log.push(["remove", id]);
            cards.splice(cards.findIndex((item) => item.key === `group:${id}`), 1);
            return true;
        },
    };
    return { bridge, log };
}
const keyEvent = (key, extra = {}) => ({ key, preventDefault() {}, stopPropagation() {}, target: { matches: () => false }, ...extra });
const cards = () => [
    { key: "loc", name: "Han", order: 1, isContainer: true },
    { key: "a", name: "Aru", order: 2, parentKey: "loc", entityType: "character" },
    { key: "b", name: "Bey", order: 3, parentKey: "loc", entityType: "character" },
    { key: "c", name: "Cem", order: 4, entityType: "character" },
    { key: "bag", name: "Kese", order: 5, parentKey: "a", isContainer: true },
];

test("G gathers the Ctrl-selected cards into a new travel group set up where they were", async () => {
    const list = cards(), { bridge, log } = store(list), h = await createMevcudatController(bridge), c = h.controller;
    let renders = 0;
    c.renderInventory = () => renders++;
    ["b", "a", "bag"].forEach((key) => c.inventorySelected.add(key));
    c.onKeyDown(keyEvent("g"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    // The bag inside the selected Aru travels with Aru and is not moved on its own; cards keep their visual order.
    assert.deepEqual(log, [["create", false], ["move", "group:g1", "loc"], ["move", "a", "group:g1"], ["move", "b", "group:g1"]]);
    assert.deepEqual(list.filter((card) => card.parentKey === "group:g1").map((card) => card.key), ["a", "b"]);
    assert.equal(list.find((card) => card.key === "bag").parentKey, "a");
    assert.equal(c.inventorySelected.size, 0);
    assert(c.openNodes.has("loc") && c.openNodes.has("group:g1"));
    // Shown once at creation (with a progress notice), once when the team is in.
    assert.equal(renders, 2);
    assert.match(h.notices.at(-2), /Seyahat Grubu 1 kuruldu · 2 kart takım olarak toplanıyor/);
    assert.match(h.notices.at(-1), /Seyahat Grubu 1 kuruldu · 2\/2 kart takım olarak toplandı/);
});

test("G without a selection sets up an empty group at the root; cards from different places gather at the root", async () => {
    const list = cards(), { bridge, log } = store(list), h = await createMevcudatController(bridge), c = h.controller;
    c.renderInventory = () => {};
    await c.gatherTravelGroup();
    assert.deepEqual(log, [["create", false]]);
    assert.equal(list.find((card) => card.key === "group:g1").parentKey, "root");
    assert.match(h.notices.at(-1), /Seyahat Grubu 1 kuruldu · kartları içine sürükleyebilir/);
    ["a", "c"].forEach((key) => c.inventorySelected.add(key));
    await c.gatherTravelGroup();
    assert.deepEqual(log.slice(1), [["create", false], ["move", "a", "group:g2"], ["move", "c", "group:g2"]]);
});

test("a team is never pulled out of its container when the group cannot be set up there", async () => {
    const list = cards(), { bridge, log } = store(list, { refuseParent: true }), h = await createMevcudatController(bridge), c = h.controller;
    c.renderInventory = () => {};
    ["a", "b"].forEach((key) => c.inventorySelected.add(key));
    assert.equal(await c.gatherTravelGroup(), false);
    assert.deepEqual(log, [["create", false], ["move", "group:g1", "loc"], ["remove", "g1"]]);
    assert.deepEqual(list.filter((card) => card.parentKey === "loc").map((card) => card.key), ["a", "b"]);
    assert.equal(list.some((card) => card.isTravelGroup), false);
    assert.equal(c.inventorySelected.size, 2);
});

test("only a plain G outside text fields starts it, and a repeated press cannot create a second group", async () => {
    const list = cards(), { bridge, log } = store(list), h = await createMevcudatController(bridge), c = h.controller;
    c.renderInventory = () => {};
    for (const extra of [{ ctrlKey: true }, { altKey: true }, { shiftKey: true }, { repeat: true },
        { target: { matches: () => true } }]) c.onKeyDown(keyEvent("g", extra));
    assert.equal(log.length, 0);
    c.onKeyDown(keyEvent("G"));
    c.onKeyDown(keyEvent("g"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(log, [["create", false]]);
});
