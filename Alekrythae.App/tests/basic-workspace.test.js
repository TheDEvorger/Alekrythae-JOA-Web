"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const { parseHTML } = require("linkedom");
const { createMevcudatController } = require("./helpers/mevcudat-controller");
const manifest = require("../manifest.json");
test("BASIC ships no map, POV or assistant runtime", () => {
    assert.equal(manifest.edition, "basic");
    assert.deepEqual(manifest.features, { map: false, assistant: false, mapTime: false, manualResources: true, rest: false });
    assert([...manifest.preloads, ...manifest.modules, ...manifest.styles, ...manifest.postStyles]
        .every(name => !/world-map|joa-world|\/pov\/|world-memory|journey-simulation/.test(name)));
});
test("a delayed Mevcudat open cannot cover a character sheet or modal", async () => {
    const h = await createMevcudatController({ getAdventureInfo: () => ({ id: "A", name: "A" }) });
    const { document, HTMLElement } = parseHTML("<html><body></body></html>");
    HTMLElement.prototype.focus = function () {};
    h.sandbox.document = document; h.controller.overlay = null;
    h.sandbox.__alekHasHardBlockingWindow = () => true;
    assert.equal(h.controller.open(), false);
    assert.equal(document.querySelector(".joa-inventory-page-shell"), null);
    h.sandbox.__alekHasHardBlockingWindow = () => false;
    assert.equal(h.controller.open(), true);
    h.controller.close();
});
test("Mevcudat opens, edits, reparents and closes without allocating terrain or writing saved map data", async () => {
    const records = [{ key: "a", name: "A", entityType: "character" }, { key: "b", name: "B", entityType: "location" }];
    const savedMap = { seed: 41, camera: { targetX: 123 }, activeTravelRoutes: [{ key: "old", seconds: 900 }] };
    const before = structuredClone(savedMap), sheets = [];
    const h = await createMevcudatController({
        getAdventureInfo: () => ({ id: "A", name: "Synthetic BASIC" }),
        listJoAInventoryEntities: () => records,
        getWorldMapState: () => { throw Error("BASIC attempted to read terrain"); },
        saveWorldMapState: () => { throw Error("BASIC attempted to save terrain"); },
        openJoAEntitySheet: (...args) => { sheets.push(args); return true; },
        moveJoAInventoryNode: async (key, target) => { records.find(x => x.key === key).parentKey = target; return true; },
    });
    const { document, HTMLElement } = parseHTML("<html><body></body></html>");
    HTMLElement.prototype.focus = function () {};
    h.sandbox.document = document;
    const c = h.controller;
    c.overlay = null;
    assert(c.open());
    assert.equal(document.querySelectorAll(".joa-tree-row").length, 2);
    assert(!/Map|GPT/.test(document.body.textContent));
    assert(document.querySelector(".basic-tavern"));
    const row = document.querySelector('[data-key="a"]');
    records[0].name = "Renamed";
    c.renderInventory();
    assert.equal(document.querySelector('[data-key="a"]'), row);
    row.onclick({ stopPropagation() {} });
    assert.equal(sheets[0][0], "a");
    assert.equal(sheets[0][1].origin, "inventory");
    assert(await c.moveInventoryNode("a", "b", 1));
    assert.equal(records[0].parentKey, "b");
    assert.equal(await c.moveInventoryNode("b", "a", 1), false);
    assert.deepEqual(savedMap, before);
    assert(h.frames.size > 0);
    c.close();
    assert.equal(h.frames.size, 0);
    assert.equal(document.querySelector(".joa-world-shell"), null);
    assert.equal(c.listeners.length, 0);
});
test("Tavern speaker controls toggle the current card without opening a map", async () => {
    const { inventoryHarness } = require("./helpers/inventory");
    let active = false, toggled;
    const h = await inventoryHarness([{ key: "character:a", name: "A", entityType: "character" }]);
    h.controller.bridge.isJoAEntityInTavern = () => active;
    h.controller.bridge.toggleJoAEntityTavern = async key => { toggled = key; active = !active; return { ok: true, active }; };
    h.controller.renderInventory();
    await h.rows()[0].querySelector(".joa-tree-tavern-speaker").onclick({ preventDefault() {}, stopPropagation() {} });
    assert.equal(toggled, "character:a");
    assert.equal(active, true);
    assert.match(h.rows()[0].innerHTML, /joa-tree-tavern-speaker active/);
    const order = ["joa-tree-caret", "joa-tree-glyph", "joa-tree-copy", "joa-tree-tavern-speaker"]
        .map(name => h.rows()[0].innerHTML.indexOf(`class="${name}`));
    assert(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), "portrait, identity, then Tavern");
    assert(!h.rows()[0].querySelector(".joa-tree-map-remove"));
});
test("a late card move cannot redraw a closed workspace", async () => {
    let finish;
    const h = await createMevcudatController({
        listJoAInventoryEntities: () => [{ key: "a" }],
        moveJoAInventoryNode: () => new Promise(resolve => { finish = resolve; }),
    });
    const c = h.controller;
    let redraws = 0;
    c.renderInventory = () => redraws++;
    const moving = c.moveInventoryNode("a", "root");
    c.overlay = null;
    finish(true);
    assert.equal(await moving, false);
    assert.equal(redraws, 0);
});
test("plain F1 starts farewell once; F2/F3/F4 and modifiers do not navigate", async () => {
    const listeners = new Map(), modules = [], calls = [];
    const sandbox = { performance: { now: () => 1000 }, document: { querySelector: () => null },
        Alekrythae: { registerModule: value => modules.push(value) },
        addEventListener: (name, listener) => listeners.set(name, listener), removeEventListener() {},
        __alekMoonFarewellExit: () => calls.push("farewell"), __alekNavigatePrimarySurface: () => calls.push("navigation"),
        __alekHasHardBlockingWindow: () => false, __alekDismissPrimaryNavigationOverlays() {},
    };
    sandbox.window = sandbox;
    vm.runInNewContext(fs.readFileSync(require.resolve("../modules/application/shortcuts.module.js"), "utf8"), sandbox);
    await modules[0].start({ eventBus: { emit() {} } });
    const press = (key, extra = {}) => listeners.get("keydown")({ key, code: key, preventDefault() {}, stopPropagation() {}, ...extra });
    for (const key of ["F2", "F3", "F4"]) press(key);
    press("F1", { ctrlKey: true });
    assert.deepEqual(calls, []);
    press("F1"); press("F1", { repeat: true });
    assert.deepEqual(calls, ["farewell"]);
});
