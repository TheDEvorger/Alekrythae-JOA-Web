"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const { parseHTML } = require("linkedom");
const compositorApi = (() => {
    const sandbox = {}; sandbox.window = sandbox;
    vm.runInNewContext(fs.readFileSync(require.resolve("../modules/application/rendering/resource-compositor.js"), "utf8"), sandbox);
    return sandbox.AlekrythaeResourceCompositor;
})();
function fixture({ filters = null, scale = 1 } = {}) {
    const { document, Event } = parseHTML('<html><body><div class="aeryth-rail"></div></body></html>');
    const host = document.querySelector(".aeryth-rail"), frames = new Map(), log = [], observers = [];
    let id = 0, lost = false, failed = false;
    const box = (left, top, width, height) => ({ left: left * scale, top: top * scale, width: width * scale, height: height * scale,
        right: (left + width) * scale, bottom: (top + height) * scale });
    host.getBoundingClientRect = () => box(0, 0, 180, 300);
    const anchors = [20, 70].map(left => {
        const meter = document.createElement("div"); meter.className = "vertical-resource-meter";
        const fill = document.createElement("div"), flow = document.createElement("div"), canvas = document.createElement("canvas");
        meter.getBoundingClientRect = () => box(left - 1, 20, 34, 202);
        fill.getBoundingClientRect = () => box(left, 121, 32, 100);
        canvas.getBoundingClientRect = () => box(left, 21, 32, 200);
        canvas.__alekResourceController = { invalidate: () => log.push("invalidate") };
        flow.append(canvas); fill.append(flow); meter.append(fill); host.append(meter); return canvas;
    });
    const sandbox = { document, devicePixelRatio: 1, queueMicrotask: fn => fn(),
        addEventListener() {}, removeEventListener() {},
        getComputedStyle: node => node === host ? { width: "180px", height: "300px", boxSizing: "border-box" } : ({ borderTopWidth: "1px",
            filter: filters?.[anchors.indexOf(node)] ?? "saturate(1.18) contrast(1.09) brightness(1.08)" }),
        requestAnimationFrame: fn => { frames.set(++id, fn); return id; }, cancelAnimationFrame: key => frames.delete(key),
        ResizeObserver: class { constructor(callback) { observers.push(callback); } observe() {} unobserve() {} disconnect() { log.push("disconnect"); } },
        AlekrythaeResourceCompositor: { colorOps: compositorApi.colorOps, create() {
            log.push("create"); const canvas = document.createElement("canvas"); canvas.getContext = () => ({ isContextLost: () => lost });
            return { canvas, begin: () => { log.push("begin"); return !lost; }, draw: (...args) => { log.push(args); return !lost && !failed; },
                removeSlot: () => log.push("slot-removed"), dispose: () => { log.push("dispose"); canvas.remove(); } };
        } },
    };
    sandbox.window = sandbox;
    vm.runInNewContext(fs.readFileSync(require.resolve("../modules/application/rendering/resource-surface.js"), "utf8"), sandbox);
    return { api: sandbox.AlekrythaeResourceSurface, host, anchors, log, frames, Event,
        lose: () => { lost = true; }, fail: () => { failed = true; }, dpr: value => { sandbox.devicePixelRatio = value; },
        resize: () => observers.forEach(callback => callback([])) };
}
test("the rail shares one GPU surface, batches draws, keeps the depleted fill cut, and releases the last slot", () => {
    const f = fixture(), handles = f.anchors.map(anchor => f.api.create(anchor));
    assert.equal(f.log.filter(value => value === "create").length, 1);
    for (const handle of handles) assert(handle.draw([{}], 32, 200, [17], [1], true));
    assert.equal(f.frames.size, 1);
    f.api.flush(); assert.equal(f.frames.size, 0);
    // The colour filter runs in the shader and the surface spans only the bars, not the 180×300 rail.
    const surface = f.host.querySelector(".energy-flow-shared");
    assert.equal(surface.style.filter, "none");
    assert.deepEqual([surface.style.left, surface.style.top, surface.style.width, surface.style.height], ["20px", "21px", "82px", "200px"]);
    const draws = f.log.filter(Array.isArray);
    assert.equal(draws.length, 2); assert.equal(draws[0].at(-1).top, 100); assert.equal(draws[0].at(-1).radius, 16);
    assert.deepEqual(draws.map(draw => [draw.at(-1).x, draw.at(-1).y, draw.at(-1).ops.length]), [[0, 0, 3], [50, 0, 3]]);
    // A paused bar keeps its last frame (as the original Canvas did) instead of exposing the flat CSS fill.
    handles[0].setActive(false); f.log.length = 0; f.api.flush();
    assert.equal(f.log.filter(Array.isArray).length, 2);
    handles[0].dispose(); assert(!f.log.includes("dispose")); handles[1].dispose();
    assert.equal(f.log.filter(value => value === "dispose").length, 1); assert.equal(f.frames.size, 0);
    assert.equal(f.host.querySelector(".energy-flow-shared"), null);
});
test("a rejected GPU draw settles on Canvas fallback without a self-retrying microtask loop", () => {
    const f = fixture(), handle = f.api.create(f.anchors[0]), frame = [[{}], 32, 200, [17], [1], true];
    handle.draw(...frame); f.fail(); f.api.flush();
    assert.equal(handle.draw(...frame), false); assert.equal(f.frames.size, 0);
    assert.equal(f.log.filter(value => value === "invalidate").length, 1);
    assert.equal(f.host.querySelector(".energy-flow-shared").style.display, "none");
    handle.dispose();
});
test("moving to another display density recomputes the shared surface and depleted-fill mask", () => {
    const f = fixture(), handle = f.api.create(f.anchors[0]);
    handle.draw([{}], 32, 200, [17], [1], true); f.api.flush(); f.log.length = 0;
    f.dpr(1.5); handle.draw([{}], 48, 300, [25], [1], true); f.api.flush();
    const target = f.log.find(Array.isArray).at(-1);
    assert.equal(target.x, 0); assert.equal(target.top, 150); assert.equal(target.radius, 24);
    assert.equal(f.host.querySelector(".energy-flow-shared").style.left, "20px");
    handle.dispose();
});
test("resource impact animation and context loss select the original Canvas fallback", () => {
    const f = fixture(), handle = f.api.create(f.anchors[0]), frame = [[{}], 32, 200, [17], [1], true];
    f.anchors[0].dispatchEvent(new f.Event("animationstart", { bubbles: true }));
    assert.equal(handle.draw(...frame), false); assert(f.log.includes("invalidate"));
    f.anchors[0].dispatchEvent(new f.Event("animationend", { bubbles: true }));
    assert.equal(handle.draw(...frame), true);
    f.lose(); assert.equal(handle.draw(...frame), false); handle.dispose();
});
test("a frame drawn for an old bar size is never composited at the new position", () => {
    const f = fixture(), anchor = f.anchors[0], handle = f.api.create(anchor);
    handle.draw([{}], 32, 200, [17], [1], true); f.api.flush();
    anchor.getBoundingClientRect = () => ({ left: 20, top: 41, width: 32, height: 180, right: 52, bottom: 221 });
    f.resize(); f.log.length = 0; f.api.flush();
    assert.equal(f.log.filter(Array.isArray).length, 0);
    assert.equal(f.log.filter(value => value === "invalidate").length, 1);
    handle.setActive(false); f.api.flush();
    assert.equal(f.log.filter(value => value === "invalidate").length, 1, "one redraw request per layout");
    handle.draw([{}], 32, 180, [17], [1], true); f.log.length = 0; f.api.flush();
    const draws = f.log.filter(Array.isArray);
    assert.equal(draws.length, 1); assert.equal(draws[0][2], 180); assert.equal(draws[0].at(-1).bottom, 180);
    handle.dispose();
});
test("a paused bar whose size changed is redrawn by its flow inside the same composite", () => {
    const f = fixture(), anchor = f.anchors[0], handle = f.api.create(anchor);
    anchor.__alekResourceController = { invalidate: () => handle.draw([{}], 32, 180, [17], [1], true) };
    handle.draw([{}], 32, 200, [17], [1], true); handle.setActive(false); f.api.flush();
    anchor.getBoundingClientRect = () => ({ left: 20, top: 41, width: 32, height: 180, right: 52, bottom: 221 });
    f.resize(); f.log.length = 0; f.api.flush();
    const draws = f.log.filter(Array.isArray);
    assert.equal(draws.length, 1); assert.equal(draws[0][2], 180);
    handle.dispose();
});
test("an unsupported colour chain stays a CSS filter, and differing ones select the Canvas fallback", () => {
    const same = fixture({ filters: ["hue-rotate(20deg)", "hue-rotate(20deg)"] }), handles = same.anchors.map(anchor => same.api.create(anchor));
    handles.forEach(handle => handle.draw([{}], 32, 200, [17], [1], true)); same.api.flush();
    assert.equal(same.host.querySelector(".energy-flow-shared").style.filter, "hue-rotate(20deg)");
    assert(same.log.filter(Array.isArray).every(draw => draw.at(-1).ops.length === 0));
    handles.forEach(handle => handle.dispose());
    const mixed = fixture({ filters: ["hue-rotate(20deg)", "none"] }), pair = mixed.anchors.map(anchor => mixed.api.create(anchor));
    mixed.api.flush();
    assert.equal(mixed.host.querySelector(".energy-flow-shared").style.display, "none");
    assert.equal(pair[0].draw([{}], 32, 200, [17], [1], true), false);
    pair.forEach(handle => handle.dispose());
});
test("the shader colour chain matches the CSS filter functions as Chromium evaluates them", () => {
    const ops = compositorApi.colorOps("saturate(1.18) contrast(109%) brightness(1.08)");
    const apply = (color, op) => [0, 1, 2].map(row => Math.min(1, Math.max(0,
        op.matrix[row] * color[0] + op.matrix[row + 3] * color[1] + op.matrix[row + 6] * color[2] + op.offset[row])));
    const reference = color => {
        const s = 1.18, [r, g, b] = color;
        const saturated = [[.213 + .787 * s, .715 - .715 * s], [.213 - .213 * s, .715 + .285 * s], [.213 - .213 * s, .715 - .715 * s]]
            .map(([x, y]) => Math.min(1, Math.max(0, x * r + y * g + (1 - x - y) * b)));
        const contrasted = saturated.map(v => Math.min(1, Math.max(0, 1.09 * v + .5 - .5 * 1.09)));
        return contrasted.map(v => Math.min(1, v * 1.08));
    };
    for (const color of [[0, 0, 0], [1, 1, 1], [.9, .1, .2], [.05, .6, .95], [.5, .5, .5]]) {
        const actual = ops.reduce(apply, color), expected = reference(color);
        actual.forEach((value, index) => assert(Math.abs(value - expected[index]) < 1e-6, JSON.stringify({ color, actual, expected })));
    }
    assert.equal(compositorApi.colorOps("none").length, 0);
    for (const value of ["hue-rotate(20deg)", "drop-shadow(0 0 2px red)", "blur(2px)", "saturate(1) saturate(1) saturate(1) saturate(1) saturate(1)"])
        assert.equal(compositorApi.colorOps(value), null, value);
});
test("an opening scale on the sheet is undone for placement, and its end measures the bars again", () => {
    const f = fixture({ scale: .9 }), handles = f.anchors.map(anchor => f.api.create(anchor));
    handles.forEach(handle => handle.draw([{}], 29, 180, [17], [1], true)); f.api.flush();
    const surface = f.host.querySelector(".energy-flow-shared");
    // Layout units: the 0.9 transform of the panel then scales the surface exactly once, onto the bars.
    [[surface.style.left, 20], [surface.style.width, 82], [surface.style.height, 200]]
        .forEach(([value, expected]) => assert(Math.abs(parseFloat(value) - expected) < .5, value + " vs " + expected));
    f.log.length = 0;
    const panel = f.host.ownerDocument.createElement("div"); panel.append(f.host); f.host.ownerDocument.body.append(panel);
    panel.dispatchEvent(new f.Event("animationend", { bubbles: true }));
    assert.equal(f.log.filter(value => value === "invalidate").length, 2);
    handles.forEach(handle => handle.dispose());
});
