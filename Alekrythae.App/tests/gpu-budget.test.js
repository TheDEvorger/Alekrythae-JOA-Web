"use strict";
// GPU budget modules: pre-filtered moon glow, sprite sparks, ambient clock and the stat-wheel cover.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const source = file => fs.readFileSync(path.join(__dirname, "../modules/application/rendering", file), "utf8");
function load(file, extra = {}) {
    const observers = [];
    const sandbox = { console, Math, Number, Map, Set, Promise, ...extra,
        MutationObserver: class { constructor(callback) { this.callback = callback; observers.push(this); } observe(target, options) { this.target = target; this.options = options; }
            disconnect() { this.disconnected = true; } },
        requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} };
    sandbox.window = sandbox;
    vm.runInContext(source(file), vm.createContext(sandbox), { filename: file });
    return { sandbox, observers };
}
const AURA_KEYFRAMES = [
    { offset: 0, computedOffset: 0, easing: "ease-in-out", transform: "scale(0.98)", opacity: "0.72" },
    { offset: 0.5, computedOffset: 0.5, easing: "ease-in-out", transform: "scale(1.08)", opacity: "1" },
    { offset: 1, computedOffset: 1, easing: "ease-in-out", transform: "scale(0.98)", opacity: "0.72" },
];
test("moon glow scales CSS filter lengths to canvas pixels and reaches the full shadow extent", () => {
    const glow = load("moon-glow.js").sandbox.AlekrythaeMoonGlow;
    const filter = "drop-shadow(rgba(92, 205, 255, 0.66) 0px 0px 34px) drop-shadow(rgba(32, 126, 223, 0.38) 0px 0px 88px)";
    assert.equal(glow.scaleLengths("blur(16px) saturate(1.18)", 1.25), "blur(20px) saturate(1.18)");
    assert.equal(glow.scaleLengths(filter, 2), filter.replace("34px", "68px").replace("88px", "176px").replaceAll(" 0px", " 0px"));
    assert.equal(glow.shadowReach(filter), 34 * 1.5 + 88 * 1.5);
    assert.equal(glow.shadowReach("drop-shadow(rgb(1, 2, 3) 4px -6px 10px)"), 6 + 15);
    assert.equal(glow.scaleOf("matrix(1.01439, 0, 0, 1.01439, 0, 0)"), 1.01439);
    assert(Number.isNaN(glow.scaleOf("matrix(1, 0, 0, 2, 0, 0)")) && glow.scaleOf("none") === 1);
});
test("moon glow mixes exactly two aura states by the aura's own animated opacity", () => {
    const glow = load("moon-glow.js").sandbox.AlekrythaeMoonGlow, states = glow.auraStates(AURA_KEYFRAMES);
    assert.deepEqual(JSON.parse(JSON.stringify(states)), [{ scale: 0.98, opacity: 0.72 }, { scale: 1.08, opacity: 1 }]);
    assert.equal(glow.weightFor(states, 0.72), 0);
    assert.equal(glow.weightFor(states, 0.86), 0.5);
    assert.equal(glow.weightFor(states, 1.2), 1);
    assert.equal(glow.auraStates([...AURA_KEYFRAMES, { ...AURA_KEYFRAMES[1], opacity: "0.9" }]), null, "a third state is not a two-frame mix");
    assert.equal(glow.auraStates(AURA_KEYFRAMES.map(frame => ({ ...frame, opacity: "1" }))), null, "equal opacities give no weight");
    assert.equal(glow.auraStates([{ ...AURA_KEYFRAMES[0], transform: "rotate(10deg)" }, AURA_KEYFRAMES[1]]), null);
});
test("moon glow reads the computed aura gradients and keeps transparent stops premultiplied", () => {
    const glow = load("moon-glow.js").sandbox.AlekrythaeMoonGlow;
    const layers = glow.parseRadialLayers("radial-gradient(circle, rgba(180, 238, 255, 0.36) 0%, rgba(104, 186, 255, 0.18) 38%, " +
        "rgba(25, 93, 255, 0.08) 56%, rgba(0, 0, 0, 0) 74%), radial-gradient(circle, rgba(130, 204, 255, 0) 48%, rgba(130, 204, 255, 0.22) 68%, rgba(0, 0, 0, 0) 84%)");
    assert.equal(layers.length, 2);
    assert.deepEqual([...layers[0].map(stop => stop.at)], [0, 0.38, 0.56, 0.74]);
    const stops = glow.premultipliedStops(layers[0]);
    assert.equal(stops[3].color, "rgba(25,93,255,0)");
    assert.equal(glow.premultipliedStops(layers[1])[2].color, "rgba(130,204,255,0)");
    assert.equal(glow.parseRadialLayers("linear-gradient(red, blue)"), null);
});
function recorder() {
    const calls = [];
    const context = new Proxy({ calls, globalAlpha: 1 }, {
        get(target, key) {
            if (key in target) return target[key];
            if (key === "createLinearGradient") return () => ({ addColorStop() {} });
            return (...args) => { calls.push([key, ...args]); };
        },
        set(target, key, value) { target[key] = value; if (key === "globalAlpha") calls.push(["alpha", value]); return true; },
    });
    return { width: 0, height: 0, getContext: () => context, context };
}
test("sprite sparks draw a trail and two discs from one atlas, thin trails with alpha × width", () => {
    const atlas = recorder(), sprites = load("spark-sprites.js", { document: { createElement: () => atlas } }).sandbox.AlekrythaeSparkSprites;
    const painter = sprites.create([[65, 164, 255]]), target = recorder().context;
    for (const radius of [0.45, 1, 1.7, 4.2, 9.5, 14]) {
        const bucket = sprites.radii[sprites.nearest(radius)];
        assert(Math.abs(bucket / radius - 1) <= 0.04, `radius ${radius} uses bucket ${bucket}`);
    }
    assert(painter.paint(target, 1, { x: 100, y: 50, tx: 70, ty: 50, color: [65, 164, 255], opacity: 0.8, lineWidth: 0.7, glowRadius: 3, coreRadius: 0.6 }));
    const draws = target.calls.filter(call => call[0] === "drawImage");
    assert.equal(draws.length, 3);
    assert(draws.every(call => call[1] === atlas), "one atlas texture lets the canvas batch every spark");
    const alphas = target.calls.filter(call => call[0] === "alpha").map(call => Math.round(call[1] * 1000) / 1000);
    assert.deepEqual(alphas, [0.56, 0.144, 0.768]);
    const strip = target.calls.find(call => call[0] === "setTransform");
    assert.deepEqual(strip.slice(1).map(v => Math.round(v * 1000) / 1000 + 0), [Math.round(30 / sprites.strip * 1000) / 1000, 0, 0, 1, 70, 50]);
    target.calls.length = 0;
    painter.paint(target, 1.5, { x: 10, y: 10, tx: 10, ty: 10, color: [65, 164, 255], opacity: 1, lineWidth: 0.7, glowRadius: 2, coreRadius: 1,
        impact: true, impactRadius: 2 });
    assert.equal(target.calls.filter(call => call[0] === "drawImage").length, 3, "no trail for a zero-length spark, plus the impact disc");
    assert.equal(painter.paint(target, 1, { x: 0, y: 0, tx: 1, ty: 1, color: [1, 2, 3], opacity: 1, lineWidth: 1, glowRadius: 1, coreRadius: 1 }), false,
        "an unknown colour falls back to the original drawing");
});
function fakeAnimation(name, { iterations = Infinity, playState = "running", currentTime = 0 } = {}) {
    const target = { isConnected: true };
    return { name, playState, currentTime, sets: [], effect: { target, getTiming: () => ({ iterations }) },
        pause() { this.playState = "paused"; }, play() { this.playState = "running"; } };
}
function ambientHarness(animations) {
    const tasks = [];
    const renderer = { addTask(owner, step, options) {
        const task = { owner, step, options, enabled: options.enabled, setEnabled(v) { task.enabled = v; }, dispose() { task.disposed = true; options.dispose?.(); } };
        tasks.push(task); return task;
    } };
    const { sandbox, observers } = load("ambient-clock.js", { __ALEK_RENDERER__: renderer });
    const scope = { getAnimations: () => animations };
    return { clock: sandbox.AlekrythaeAmbientClock, scope, tasks, observers, renderer };
}
test("ambient clock advances only infinite scene animations on the shared renderer frames", () => {
    const loop = fakeAnimation("float", { currentTime: 500 }), once = fakeAnimation("show", { iterations: 1 }), idle = fakeAnimation("x", { playState: "idle" });
    const h = ambientHarness([loop, once, idle]), controller = h.clock.drive(h.scope);
    assert.equal(controller.size(), 1);
    assert.equal(loop.playState, "paused");
    assert.equal(once.playState, "running", "finite animations stay native");
    const task = h.tasks[0];
    assert(task.enabled && task.options.fps === 60 && task.options.profileAware === undefined, "profile-aware: 30 Hz in the efficient profile");
    task.step(0, 33.3); task.step(0, 33.4);
    assert.equal(Math.round(loop.currentTime * 10) / 10, 566.7);
    controller.release();
    assert.equal(loop.playState, "running", "released animations continue natively from the same moment");
    assert.equal(Math.round(loop.currentTime * 10) / 10, 566.7);
    assert(task.disposed && h.observers[0].disconnected);
});
test("ambient clock never revives an animation that a class change cancelled", () => {
    const loop = fakeAnimation("float"), h = ambientHarness([loop]);
    h.clock.drive(h.scope);
    loop.playState = "idle"; loop.currentTime = null;
    h.observers[0].callback([]);
    h.tasks[0].step(0, 33);
    assert.equal(loop.currentTime, null, "no time is written after the cancellation");
    assert.equal(h.tasks[0].enabled, false);
});
test("the stat wheel pauses the covered character sheet and resumes it when closed", () => {
    const calls = [], panel = { contains: () => false }, body = { children: [] };
    let overlay = null;
    const document = { body, querySelector: selector => selector.includes("alek-stat-modal-overlay") ? overlay : selector === ".character-detail-panel" ? panel : null };
    const { sandbox, observers } = load("modal-cover.js", { document,
        __ALEK_RESOURCE_GOVERNOR__: { pauseScope: node => calls.push(["pause", node]), resumeScope: node => calls.push(["resume", node]) } });
    const stop = sandbox.AlekrythaeModalCover.start();
    assert.deepEqual(calls, []);
    overlay = {}; observers[0].callback([]);
    observers[0].callback([]);
    assert.deepEqual(calls, [["pause", panel]], "one pause while the wheel stays open");
    overlay = null; observers[0].callback([]);
    assert.deepEqual(calls, [["pause", panel], ["resume", panel]]);
    stop();
    assert(observers[0].disconnected);
});
