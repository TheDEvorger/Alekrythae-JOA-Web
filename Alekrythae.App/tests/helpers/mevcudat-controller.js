"use strict";
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const { FakeNode } = require("./fake-dom");
async function createMevcudatController(bridge = {}) {
    const frames = new Map(), notices = [], modules = [];
    let id = 0;
    const sandbox = {
        console, setTimeout, clearTimeout, queueMicrotask,
        Notice: function (message) { notices.push(message); },
        requestAnimationFrame: callback => { frames.set(++id, callback); return id; },
        cancelAnimationFrame: handle => frames.delete(handle),
        addEventListener() {}, removeEventListener() {},
        document: { querySelector: () => null, getElementById: () => null, createElement: tag => new FakeNode(tag) },
        Alekrythae: { registerModule: module => modules.push(module) },
    };
    sandbox.window = sandbox;
    const context = vm.createContext(sandbox);
    const paths = ["adventures/session/ownership", "mevcudat/tree/projection", "mevcudat/view/keyed-tree", "mevcudat/view/row",
        "mevcudat/session/ownership", "mevcudat/session/actions", "mevcudat/session/travel-group", "mevcudat/view/shell", "mevcudat/view/row-model",
        "mevcudat/view/row-events", "mevcudat/view/renderer", "mevcudat/view/controller", "mevcudat/view/pointer", "mevcudat/mevcudat.module"];
    for (const name of paths) {
        const file = path.resolve(__dirname, "../../modules", name + ".js");
        vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: file });
    }
    const module = modules[0];
    await module.start({ bridge, eventBus: { emit() {} } });
    const controller = module.controller;
    controller.overlay = new FakeNode("section");
    controller.state = { adventureId: "A" };
    controller.inventoryPage = false; // Shared keyed rows also support a scrollable card list.
    return { controller, sandbox, context, notices, frames, flushFrames() {
        const queued = [...frames.values()]; frames.clear(); queued.forEach(callback => callback(1000));
    } };
}
module.exports = { createMevcudatController };
