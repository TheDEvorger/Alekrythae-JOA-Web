"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function fixture({ failed = false } = {}) {
    const frames = [],
        tasks = [],
        acquired = [],
        released = [];
    let shown = true, presents = 0, clears = 0, height = 12, cached = null, presented = 0;
    class Canvas {
        getContext() {
            return { clearRect() {}, translate() {}, rotate() {}, drawImage() {} };
        }
    }
    const sandbox = {
        HTMLCanvasElement: Canvas,
        document: { createElement: () => new Canvas() },
        requestAnimationFrame: (callback) => frames.push(callback),
        setTimeout: () => 1,
        clearTimeout() {},
    };
    sandbox.window = sandbox;
    vm.runInNewContext(
        fs.readFileSync(path.join(__dirname, "../modules/application/rendering/resource-flow.js"), "utf8"),
        sandbox,
    );
    const context = { save() {}, restore() {}, translate() {}, rotate() {}, drawImage() {} };
    const mount = sandbox.AlekrythaeResourceFlow.create({
        clamp: (value, min, max) => Math.max(min, Math.min(max, value)),
        isDrawable: () => shown,
        isViewportDrawable: () => shown,
        acquireImage(url) {
            acquired.push(url);
            return {
                state: failed ? "error" : "ready",
                image: {},
                promise: failed ? Promise.reject(new Error("missing texture")) : Promise.resolve({}),
            };
        },
        releaseImage: (url) => released.push(url),
        // Mirrors the renderer: canvas size is cached until a resize observer or task invalidation drops it.
        frameSize: () => (cached ||= { width: 400, height, pixelWidth: 400, pixelHeight: height }),
        fitFrameBuffer: () => { clears++; return { context, width: 400, height: 12, pixelWidth: 400, pixelHeight: 12 }; },
        presentFrame(_canvas, _buffer, _width, pixelHeight) { presents++; presented = pixelHeight; },
        addTask(_canvas, draw) {
            const task = {
                draw,
                enabled: false,
                disposed: false,
                setEnabled(value) {
                    this.enabled = value;
                },
                invalidate() { cached = null; },
                dispose() {
                    this.disposed = true;
                    this.enabled = false;
                },
            };
            tasks.push(task);
            return task;
        },
        observeVisibility(_canvas, callback) {
            callback(shown);
            return () => {};
        },
    });
    const controller = mount(new Canvas(), { layers: [{ url: "mana.png", opacity: 1, duration: 12 }] });
    return {
        controller,
        frames,
        tasks,
        acquired,
        released,
        presents: () => presents,
        presented: () => presented,
        resizeWithoutObserver: (value) => { height = value; },
        clears: () => clears,
        hide: () => {
            shown = false;
        },
    };
}

test("an opening animation cannot re-enable a resource after it was paused or disposed", () => {
    const f = fixture();
    f.controller.setActive(true);
    assert.equal(f.tasks[0].enabled, true);
    f.controller.setActive(false);
    f.frames.splice(0).forEach((callback) => callback());
    assert.equal(f.tasks[0].enabled, false);
    f.controller.setActive(true);
    f.controller.dispose();
    f.frames.splice(0).forEach((callback) => callback());
    f.controller.setActive(true);
    assert.equal(f.tasks[0].enabled, false);
    assert.deepEqual(f.released, ["mana.png"]);
    assert.deepEqual(f.acquired, ["mana.png"]);
});

test("a missing texture is acquired once across animation frames and released on close", async () => {
    const f = fixture({ failed: true });
    f.controller.setActive(true);
    await Promise.resolve();
    for (let frame = 0; frame < 120; frame++) f.tasks[0].draw(frame * 17, 17);
    assert.deepEqual(f.acquired, ["mana.png"]);
    f.controller.dispose();
    f.controller.dispose();
    assert.deepEqual(f.released, ["mana.png"]);
});

test("repeated visibility sync does not queue another opening animation", () => {
    const f = fixture();
    f.controller.setActive(true);
    for (let i = 0; i < 20; i++) f.controller.setActive(true);
    assert.equal(f.frames.length, 1);
    f.hide();
    f.controller.invalidate();
    assert.equal(f.tasks[0].enabled, false);
    f.controller.dispose();
});
test("resource flow keeps pixel-perfect motion while skipping identical whole-pixel frames", () => {
    const f = fixture();
    f.controller.setActive(true); f.frames.splice(0).forEach(callback => callback());
    const before = f.presents(), expected = new Set();
    for (let frame = 1; frame <= 120; frame++) {
        expected.add(Math.round((frame / 60 / 12) * 400));
        f.tasks[0].draw(frame * 1000 / 60, 1000 / 60);
    }
    // The reference still advances at 60 Hz; repeated device-pixel positions have identical pixels.
    assert.equal(f.presents() - before, expected.size);
    assert(f.presents() - before < 90);
    assert.equal(f.clears(), f.presents());
    f.controller.dispose();
});

test("priming after a resize draws at the current size even before the size observer runs", () => {
    const f = fixture();
    f.controller.setActive(true); f.frames.splice(0).forEach(callback => callback());
    f.tasks[0].draw(1000 / 60, 1000 / 60);
    assert.equal(f.presented(), 12);
    f.resizeWithoutObserver(30);
    assert.equal(f.controller.prime(), true);
    assert.equal(f.presented(), 30);
    f.controller.dispose();
});
