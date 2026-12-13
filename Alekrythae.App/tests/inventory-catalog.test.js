"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const { catalogHarness, catalogFixture } = require("./helpers/inventory-catalog");

test("real catalog bridge and payload retain the complete legacy card output and normalization effects", () => {
    const fixture = catalogFixture(36);
    fixture.records.push(
        { key: "character:special", type: "character", entity: { id: "special", __special: true } },
        { key: "character:location", type: "character", entity: { id: "location", __location: true } },
        { key: "mount:horse", type: "mount", entity: { id: "horse", containerKey: "character:1" } },
        {
            key: "character:child",
            type: "character",
            entity: {
                id: "child",
                name: "İpek",
                containerKey: "character:1",
                avatarCrop: { x: -2, y: 300, scale: 10 },
                isDead: true,
                unknownExtension: { keep: true },
            },
        },
        { key: "location:legacy", type: "location", entity: { id: "legacy", name: "Ev", parentLocationId: "0" } },
    );
    fixture.records[2].entity.containerKey = "location:missing";
    fixture.records[3].entity.title = "Varlık / Yaratık";
    fixture.records[3].entity.className = " İzci ";
    const old = catalogHarness({ ...structuredClone(fixture), legacy: true });
    const current = catalogHarness(structuredClone(fixture));
    const expected = old.bridge.listJoAInventoryEntities(),
        actual = current.bridge.listJoAInventoryEntities();
    assert.deepEqual(actual, expected);
    assert.deepEqual(current.state.records, old.state.records);
    assert.deepEqual(current.bridge.listJoAEntities(), old.bridge.listJoAEntities());
    assert.equal(actual.find((item) => item.key === "character:1").childrenCount, 1);
    assert.equal(actual.find((item) => item.key === "character:1").subtitle, "Yolcu 23");
    assert.equal(actual.find((item) => item.key === "character:3").subtitle, "İzci");
    assert.equal(actual.find((item) => item.key === "character:2").parentKey, "root");
    assert(!actual.some((item) => item.key === "mount:horse"));
});

test("one catalog snapshot supplies every payload count without rescanning the canonical records", () => {
    const h = catalogHarness(catalogFixture(1000));
    const result = h.bridge.listJoAInventoryEntities();
    assert.equal(result.length, 1100);
    assert.deepEqual(h.counters, {
        records: 1,
        parents: 2000,
        resolve: 1,
        game: 1,
        map: 1,
        payloadScans: 0,
        payload: 1000,
    });
    const old = catalogHarness({ ...catalogFixture(20), legacy: true });
    old.bridge.listJoAInventoryEntities();
    assert.equal(old.counters.records, 21);
    assert.equal(old.counters.payloadScans, 20);
    assert.equal(old.counters.resolve, 2);
});

test("people counts include characters inside locations and nested groups without counting locations", () => {
    const fixture = {
        groups: [
            { id: "outer", members: ["stale"], groupNumber: 7 },
            { id: "inner", parentKey: "location:room", groupNumber: 8 },
        ],
        records: [
            { key: "location:room", type: "location", entity: { id: "room", containerKey: "group:outer" } },
            { key: "character:a", type: "character", entity: { id: "a", containerKey: "location:room" } },
            { key: "character:b", type: "character", entity: { id: "b", containerKey: "group:inner" } },
        ],
    };
    const h = catalogHarness(structuredClone(fixture)),
        old = catalogHarness({ ...structuredClone(fixture), legacy: true });
    const before = structuredClone(h.state.game.joaTravelGroups),
        actual = h.bridge.listJoAInventoryEntities();
    assert.deepEqual(actual, old.bridge.listJoAInventoryEntities());
    assert.equal(actual[0].name, "Seyahat Grubu 7 - 2 Kişi");
    assert.equal(actual[1].personCount, 1);
    assert.deepEqual(h.state.game.joaTravelGroups, before);
});

test("ten thousand nested groups share descendant totals without overflowing the JavaScript stack", () => {
    const groups = Array.from({ length: 10000 }, (_, index) => ({
        id: `g${index}`,
        parentKey: index ? `group:g${index - 1}` : "root",
    }));
    const records = [{ key: "character:a", type: "character", entity: { id: "a", containerKey: "group:g9999" } }];
    const h = catalogHarness({ groups, records }),
        actual = h.bridge.listJoAInventoryEntities();
    assert.equal(actual.length, 10001);
    assert(actual.slice(0, 10000).every((item) => item.personCount === 1));
    assert.equal(h.counters.records, 1);
});

test("cyclic and duplicate group IDs preserve legacy counting results without recursive traversal", () => {
    for (const duplicate of [false, true]) {
        const fixture = {
            groups: [
                { id: "a", parentKey: "group:b" },
                { id: "b", parentKey: "group:a" },
            ],
            records: [{ key: "character:c", type: "character", entity: { id: "c", containerKey: "group:a" } }],
        };
        if (duplicate) fixture.groups.push({ id: "a", parentKey: "root" });
        const current = catalogHarness(structuredClone(fixture));
        const old = catalogHarness({ ...structuredClone(fixture), legacy: true });
        assert.deepEqual(current.bridge.listJoAInventoryEntities(), old.bridge.listJoAInventoryEntities());
    }
});

test("vehicle cards keep their 3 m role and location container identity through inventory projection", () => {
    const records = [
        {
            key: "location:boat",
            type: "location",
            entity: { id: "boat", name: "Gemi", title: "Taşıt", isVehicle: true },
        },
        {
            key: "character:crew",
            type: "character",
            entity: { id: "crew", name: "Yolcu", containerKey: "location:boat" },
        },
    ];
    const h = catalogHarness({ records });
    for (const result of [h.bridge.listJoAEntities(), h.bridge.listJoAInventoryEntities()]) {
        const vehicle = result.find((item) => item.key === "location:boat");
        assert.equal(vehicle.entityType, "vehicle");
        assert.equal(vehicle.worldDiameterM, 3);
        assert.equal(vehicle.subtitle, "Taşıt");
        assert.equal(vehicle.isContainer, true);
        assert.equal(vehicle.childrenCount, 1);
        assert.equal(result.find((item) => item.key === "character:crew").parentKey, vehicle.key);
    }
});

test("fresh reads respect adventure identity and tombstones and return detached card data", () => {
    const fixture = catalogFixture(2),
        h = catalogHarness({ ...fixture, adventureId: "A" });
    const first = h.bridge.listJoAInventoryEntities();
    first.find((item) => item.key === "character:1").health.current = 0;
    assert.equal(h.state.records[1].entity.health.current, 24);
    h.state.adventureId = "B";
    h.state.game = { joaTravelGroups: [], joaTravelGroupsRevision: 6, joaTravelGroupsTombstone: true };
    h.state.map = { travelGroups: fixture.groups, travelGroupsRevision: 5 };
    h.state.live = { adventureId: "A", groups: fixture.groups, revision: 99 };
    h.state.records = [
        { key: "character:1", type: "character", entity: { id: "1", name: "Yeni", containerKey: "group:g0" } },
    ];
    const second = h.bridge.listJoAInventoryEntities();
    assert.equal(second.length, 1);
    assert.equal(second[0].name, "Yeni");
    assert.equal(second[0].parentKey, "root");
    assert.equal(h.sandbox.__ALEK_JOA_INVENTORY_PROJECTION__.tombstone, true);
    assert.equal(h.sandbox.__ALEK_JOA_INVENTORY_PROJECTION__.count, 0);
});
