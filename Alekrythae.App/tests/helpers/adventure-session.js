"use strict";
const fs = require("node:fs"),
    path = require("node:path"),
    vm = require("node:vm"),
    acorn = require("acorn");
const legacy = fs.readFileSync(path.resolve(__dirname, "../../legacy/legacy-app.js"), "utf8");
const ast = acorn.parse(legacy, { ecmaVersion: "latest" });
const initializers = new Map(),
    methods = new Map();
function walk(node) {
    if (!node || typeof node !== "object") return;
    if (node.type === "VariableDeclarator" && node.id.name && node.init) initializers.set(node.id.name, node.init);
    if (node.type === "Property" && node.method) methods.set(node.key.name, node);
    for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(walk);
        else if (value?.type) walk(value);
    }
}
walk(ast);
const clone = (value) => JSON.parse(JSON.stringify(value));
function deferred() {
    let resolve, reject;
    const promise = new Promise((yes, no) => {
        resolve = yes;
        reject = no;
    });
    return { promise, resolve, reject };
}
function legacyHarness() {
    const timers = new Map(),
        events = [],
        writes = [],
        notices = [],
        baseline = new Map();
    let serial = 0,
        normalizations = 0,
        game = { infiniteWorldMap: { adventureId: "A", entities: [], camera: { targetX: 1 } } };
    const ctx = vm.createContext({
        console,
        Promise,
        Date,
        activeAdventure: { id: "A", folder: "A" },
        setTimeout: (run) => {
            timers.set(++serial, run);
            return serial;
        },
        clearTimeout: (id) => timers.delete(id),
        __dataBaseline: baseline,
        __dataBaselineReady: true,
        __dataBaselineAdventureId: "A",
        __alekPersistenceQueue: Promise.resolve(),
        prepareDataModelForPersistence() {},
        captureDataPersistenceBaseline() {},
        recordViewHistoryChange() {},
        dataPersistenceDomains: () => ({ story: { path: "story", value: game } }),
        cloneData: clone,
        storyData: {},
        __alekSafeClone: clone,
        __dataFingerprint: (_key, value) => JSON.stringify(value),
        gameDocumentKeyFromLogicalPath: (key) => key,
        joaDocumentStore: {
            writeBatch: async (folder, jobs) => {
                writes.push({ folder, jobs });
            },
        },
        joaContainment: { busy: false, prune() {} },
        Notice: function (message) {
            notices.push(message);
        },
        normalizeGameRuntime: () => {
            normalizations++;
            return game;
        },
        __alekGetInfiniteMapState: () => game.infiniteWorldMap,
        __alekResolveJoATravelGroups: () => ({ groups: [], revision: 0, tombstone: true }),
        __alekNormalizeWorldLayer: (value) => value || "surface",
        __alekNormalizeJoAMapImages: (value) => value,
        __alekNormalizeJoATravelGroups: (value) => value,
        JOA_TRAVEL_SPEED_UNIT: "mps-v1",
        JOA_UNIT_DIAMETER_M: 1,
        CustomEvent: function (type, { detail }) {
            this.type = type;
            this.detail = detail;
        },
        dispatchEvent: (event) => events.push(event),
    });
    ctx.window = ctx;
    for (const relative of [
        "session/ownership.js",
        "ui/modals.js",
        "session/deferred.js",
        "session/loader.js",
        "session/operations.js",
        "session/records.js",
        "session/transfers.js",
        "session/host-reload.js",
        "persistence/snapshot-writer.js",
    ]) {
        const filename = path.resolve(__dirname, "../../modules/adventures", relative);
        vm.runInContext(fs.readFileSync(filename, "utf8"), ctx, { filename });
    }
    for (const relative of ["media/import/adventure-media.js", "character-sheet/inventory/cropper.js"]) {
        const filename = path.resolve(__dirname, "../../modules", relative);
        vm.runInContext(fs.readFileSync(filename, "utf8"), ctx, { filename });
    }
    const init = (name) => {
        const node = initializers.get(name);
        if (!node) throw Error("Missing initializer " + name);
        return (ctx[name] = vm.runInContext(legacy.slice(node.start, node.end), ctx));
    };
    for (const name of ["joaSession", "persistNewDataModel", "saveToDB", "joaAutoSave", "scheduleAutoSave"]) init(name);
    const bridge = {};
    const initMethod = (name) => {
        const node = methods.get(name);
        if (!node) throw Error("Missing legacy method " + name);
        Object.assign(bridge, vm.runInContext(`({${legacy.slice(node.start, node.end)}})`, ctx));
        return bridge[name];
    };
    for (const name of [
        "getAdventureSession",
        "getWorldMapState",
        "saveWorldMapState",
        "saveJoATravelGroups",
        "cancelJoATravelRoute",
        "openJoAMapImagePicker",
        "openJoAEntitySheet",
        "placeJoAInventoryNodeOnMap",
        "startJoAEncounter",
    ]) {
        initMethod(name);
    }
    const switchTo = (id) => {
        ctx.joaSession.begin();
        ctx.activeAdventure = { id, folder: id };
        game = { infiniteWorldMap: { adventureId: id, entities: [], camera: { targetX: 99 } } };
        ctx.__dataBaselineAdventureId = id;
        baseline.clear();
        ctx.joaSession.ready();
    };
    const flush = () => {
        const pending = [...timers.values()];
        timers.clear();
        pending.forEach((run) => run());
    };
    return {
        ctx,
        bridge,
        timers,
        events,
        writes,
        notices,
        baseline,
        switchTo,
        flush,
        init,
        initMethod,
        game: () => game,
        normalizations: () => normalizations,
    };
}
module.exports = { legacyHarness, deferred, clone };
