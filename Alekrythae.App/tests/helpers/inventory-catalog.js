"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const app = path.resolve(__dirname, "../..");
const source = fs.readFileSync(path.join(app, "legacy/legacy-app.js"), "utf8");
const baseline = fs.readFileSync(path.join(app, "../tools/fixtures/inventory-catalog-baseline.js"), "utf8");
const modules = [
    "mevcudat/catalog/vehicles.js",
    "world-state/travel-groups/catalog.js",
    ...["entities", "people-counts", "groups", "legacy-adapter"].map((name) => `mevcudat/catalog/${name}.js`),
];
const extract = (start, end) => {
    const from = source.indexOf(start),
        to = source.indexOf(end, from);
    if (from < 0 || to < 0) throw new Error(`Missing legacy source boundary: ${start}`);
    return source.slice(from, to);
};

function catalogHarness({
    records = [],
    groups = [],
    adventureId = "A",
    live = null,
    revision = 5,
    tombstone = false,
    legacy = false,
} = {}) {
    const counters = { records: 0, parents: 0, resolve: 0, game: 0, map: 0, payloadScans: 0, payload: 0 };
    const state = {
        records,
        game: { joaTravelGroups: groups, joaTravelGroupsRevision: revision, joaTravelGroupsTombstone: tombstone },
        map: {},
        adventureId,
        live,
    };
    const parentOf = (entity, type) => {
        counters.parents++;
        return typeof entity.containerKey === "string"
            ? entity.containerKey
            : (type === "location" ? entity.parentLocationId : entity.locationId)
              ? `location:${type === "location" ? entity.parentLocationId : entity.locationId}`
              : "root";
    };
    const allRecords = () => {
        counters.records++;
        return state.records.map((record) => ({ ...record }));
    };
    const resource = (entity, key, maximum) => {
        if (!entity[key]) entity[key] = { current: maximum, maximum };
        return entity[key];
    };
    const sandbox = {
        structuredClone,
        JOA_UNIT_DIAMETER_M: 1,
        JOA_TRAVEL_SPEED_UNIT: "mps-v1",
        JOA_DEFAULT_TRAVEL_SPEED_MPS: 1.4,
        Alekrythae: { manifest: { architectureRevision: 216 } },
        allJourneyEntityRecords: allRecords,
        entityContainerKey: parentOf,
        normalizeGameRuntime: () => {
            counters.game++;
            return state.game;
        },
        __alekGetInfiniteMapState: () => {
            counters.map++;
            return state.map;
        },
        __alekSafeClone: structuredClone,
        __alekNormalizeWorldLayer: (key) =>
            ["surface", "sky", "underground", "cosmic"].includes(key) ? key : "surface",
        directJourneyEntityRecords: (key) => {
            counters.payloadScans++;
            return allRecords().filter((record) => parentOf(record.entity, record.type) === key);
        },
        usesIndividualSheetType: (type) => type === "character",
        ensureEntitySheetFields: (entity) => {
            entity.title ||= "Yolcu";
        },
        ensureCharacterHealth: (entity) => resource(entity, "health", 24),
        ensureArcanaReserve: (entity) => resource(entity, "arcanaReserve", 240),
        ensureStamina: (entity) => resource(entity, "stamina", 100),
        ensureMetanet: (entity) => resource(entity, "metanet", 100),
        fullNameOf: (entity) => `${entity.name || ""} ${entity.surname || ""}`.trim(),
        entitySubtitleForContainer: ({ entity }) => entity.title || "",
        r23EntityAccent: (entity) => (entity.identityAccent ||= "#123456"),
        r21EnsureSheetModules: (entity) => ({ journey: entity.journey !== false }),
        joaNormalizeStoredTravelSpeed: (entity, fallback) => Number(entity.travelSpeed) || fallback,
    };
    sandbox.window = sandbox;
    const context = vm.createContext(sandbox);
    for (const relative of modules)
        vm.runInContext(fs.readFileSync(path.join(app, "modules", relative), "utf8"), context);
    Object.assign(sandbox, {
        __alekTravelGroupNumber: sandbox.AlekrythaeTravelGroups.number,
        __alekTravelGroupAutoName: sandbox.AlekrythaeTravelGroups.name,
        __alekCollectJoATravelGroups: (game, map) => {
            counters.resolve++;
            return sandbox.AlekrythaeTravelGroups.collect(game, map, state.live, state.adventureId);
        },
    });
    // Exercise the real payload, factory wiring and bridge methods, with only
    // the upstream legacy data/resource operations substituted at this boundary.
    vm.runInContext(
        extract("const joaRecordPayload=", "const joaInventory=") + "\nglobalThis.payloadForTest=joaRecordPayload;",
        context,
    );
    const actualPayload = sandbox.payloadForTest;
    sandbox.payloadForTest = (...args) => {
        counters.payload++;
        return actualPayload(...args);
    };
    vm.runInContext(
        extract("const joaInventory=", "const joaNestedMembersOf=").replace(
            "payload:joaRecordPayload",
            "payload:payloadForTest",
        ),
        context,
    );
    const bridge = vm.runInContext(
        legacy ? baseline : `({${extract("    listJoAEntities(){", "    getJoAEntityDetail(")}})`,
        context,
    );
    return {
        bridge,
        state,
        counters,
        sandbox,
        resetCounters() {
            for (const key of Object.keys(counters)) counters[key] = 0;
        },
    };
}

function catalogFixture(count) {
    const records = [],
        groups = [];
    for (let index = 0; index < count; index++) {
        if (index % 10 === 0)
            groups.push({
                id: `g${index / 10}`,
                groupNumber: index / 10 + 1,
                parentKey: "root",
                members: [],
                order: index,
            });
        const type = index % 7 === 0 ? "location" : "character";
        records.push({
            key: `${type}:${index}`,
            type,
            entity: {
                id: String(index),
                name: `Kart ${index}`,
                containerKey: `group:g${Math.floor(index / 10)}`,
                joaOrder: index,
                title: "Yolcu 23",
            },
        });
    }
    return { records, groups };
}
module.exports = { catalogHarness, catalogFixture };
