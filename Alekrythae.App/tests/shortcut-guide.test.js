"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");

// The shortcut module with the "Kısayollar" list open.
async function withGuide() {
    const log = [], modules = [];
    let open = true, onKey;
    const sandbox = {
        performance: { now: () => 1000 },
        document: { querySelector: (selector) => (open && selector === ".shortcut-atlas-shade" ? {} : null) },
        addEventListener: (type, handler) => (onKey = handler), removeEventListener() {},
        Alekrythae: { registerModule: (module) => modules.push(module) },
        __alekCloseShortcutHelp: () => ((open = false), log.push("close")),
        __alekOpenStoryClock: () => (log.push("clock"), true),
        __alekMoonFarewellExit: () => log.push("farewell"),
    };
    sandbox.window = sandbox;
    const file = path.resolve(__dirname, "../modules/application/shortcuts.module.js");
    vm.runInContext(fs.readFileSync(file, "utf8"), vm.createContext(sandbox), { filename: file });
    await modules[0].start({ eventBus: { emit() {} } });
    const press = (key, extra = {}) => {
        let prevented = false;
        onKey({ key, code: key, target: {}, preventDefault: () => (prevented = true), stopPropagation() {}, ...extra });
        return { log: log.splice(0), prevented, open };
    };
    return press;
}

test("a key on the open shortcut list closes the list and does its work", async () => {
    assert.deepEqual((await withGuide())("F1"), { log: ["close", "farewell"], prevented: true, open: false });
    assert.deepEqual((await withGuide())("t"), { log: ["close", "clock"], prevented: true, open: false });
    // Mevcudat and the palette handle these themselves, after the list is gone.
    for (const key of ["K", "m", "c", "g", "Delete"]) assert.deepEqual((await withGuide())(key), { log: ["close"], prevented: false, open: false });
    assert.equal((await withGuide())("g", { altKey: true, code: "KeyG" }).open, false);
});

test("other keys leave the list open and F-keys never reach the browser", async () => {
    for (const key of ["F2", "F3", "F4"]) assert.deepEqual((await withGuide())(key), { log: [], prevented: true, open: true });
    for (const extra of [{ ctrlKey: true }, { repeat: true }]) assert.equal((await withGuide())("k", extra).open, true);
    assert.deepEqual((await withGuide())("F11"), { log: [], prevented: false, open: true });
});
