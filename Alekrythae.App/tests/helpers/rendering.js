"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {FakeNode} = require("./fake-dom");
const app = path.resolve(__dirname, "../..");
const manifest = require("../../manifest.json");

function loadRendering(context, {world = false} = {}) {
    const prefix = world ? "modules/world-map/" : "modules/world-map/rendering/";
    for (const file of manifest.modules.filter(file => file.startsWith(prefix) ||
        file === "modules/world-map/generation/worker-runtime.js" || file === "modules/world-map/generation/work-queue.js" ||
        file.startsWith("modules/world-map/painting/"))) {
        vm.runInContext(fs.readFileSync(path.join(app, file), "utf8"), context, {filename: file});
    }
}

function renderingHarness({world = false} = {}) {
    const timers = new Map(), frames = new Map(), listeners = new Map();
    let id = 0;
    class SvgNode extends FakeNode {
        replaceChildren(...nodes) { this.childNodes = nodes; }
        removeAttribute(name) { delete this.attributes[name]; }
    }
    const svg = new SvgNode("svg"), canvas = new SvgNode("canvas");
    Object.assign(canvas, {clientWidth: 640, clientHeight: 360,
        parentElement: {querySelector: name => name === ".joa-vector-terrain" ? svg : null},
        getBoundingClientRect: () => ({left: 0, top: 0})});
    const sandbox = {
        console, performance: {now: () => 1000}, AlekrythaeWorldMap: {},
        document: {createElementNS: (_namespace, name) => new SvgNode(name)},
        setTimeout: fn => { timers.set(++id, fn); return id; },
        clearTimeout: handle => timers.delete(handle),
        requestAnimationFrame: fn => { frames.set(++id, fn); return id; },
        cancelAnimationFrame: handle => frames.delete(handle),
        addEventListener(name, fn) { const set = listeners.get(name) || new Set(); set.add(fn); listeners.set(name, set); },
        removeEventListener(name, fn) { listeners.get(name)?.delete(fn); }
    };
    sandbox.window = sandbox;
    const context = vm.createContext(sandbox);
    loadRendering(context, {world});
    const flush = queue => { const callbacks = [...queue.values()]; queue.clear(); callbacks.forEach(fn => fn()); };
    const flushTimers = ({untilIdle = false} = {}) => {
        let rounds = 0;
        do {
            flush(timers);
            if (++rounds > 10000) throw new Error("Terrain timers did not settle");
        } while (untilIdle && timers.size);
    };
    return {context, sandbox, NS: sandbox.AlekrythaeWorldMap, canvas, svg, timers, frames, listeners,
        flushFrames: () => flush(frames), flushTimers};
}

module.exports = {loadRendering, renderingHarness};
