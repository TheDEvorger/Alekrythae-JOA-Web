"use strict";
const test = require("node:test"),
    assert = require("node:assert/strict"),
    fs = require("node:fs"),
    path = require("node:path"),
    vm = require("node:vm");
const { renderingHarness } = require("./helpers/rendering");
function harness() {
    const h = renderingHarness();
    vm.runInContext(
        fs.readFileSync(path.join(__dirname, "../modules/application/rendering/frame-clock.js"), "utf8"),
        h.context,
    );
    return { ...h, clock: h.sandbox.AlekrythaeFrameClock };
}
function frames(clock, refresh, fps, seconds = 6) {
    const task = { lastFrame: 0, nextFrame: 0 },
        shown = [];
    for (let i = 0; i < refresh * seconds; i++) {
        const now = 1000 + (i * 1000) / refresh + [-0.17, 0.12, -0.23, 0.21][i % 4];
        if (clock.advance(task, now, fps) !== null) shown.push(now);
    }
    return shown;
}
test("small display timestamp jitter does not drop every seventh 60 Hz wheel frame", () => {
    const { clock } = harness(),
        shown = frames(clock, 60, 60);
    assert.equal(shown.length, 360);
    assert(Math.max(...shown.slice(1).map((v, i) => v - shown[i])) < 18);
});
test("high refresh displays respect the 60 Hz limit without drifting", () => {
    const { clock } = harness(),
        shown = frames(clock, 120, 60);
    assert(Math.abs(shown.length - 360) <= 1);
    assert(Math.max(...shown.slice(1).map((v, i) => v - shown[i])) < 18);
});
test("24 and 30 Hz tasks retain their requested average cadence", () => {
    const { clock } = harness();
    for (const fps of [24, 30]) {
        const shown = frames(clock, 60, fps);
        assert(Math.abs(shown.length - fps * 6) <= 1);
    }
});
test("resuming and invalidation draw immediately without replaying missed frames", () => {
    const { clock } = harness(),
        task = { lastFrame: 0, nextFrame: 0 };
    assert(clock.advance(task, 1000, 60) > 0);
    assert.equal(clock.advance(task, 1002, 60), null);
    assert.equal(clock.advance(task, 6000, 60), 100);
    assert.equal(clock.advance(task, 6000, 60), null);
    task.lastFrame = task.nextFrame = 0;
    assert(clock.advance(task, 6002, 60) > 0);
    assert(clock.advance(task, 6003, 24) > 0, "changing the rate starts its new cadence immediately");
});
test("tasks of one rate started at different moments draw on the same display frames", () => {
    const { clock } = harness(),
        first = { lastFrame: 0, nextFrame: 0 },
        second = { lastFrame: 0, nextFrame: 0 },
        shown = [[], []];
    for (let i = 0; i < 360; i++) {
        const now = 1000 + (i * 1000) / 60 + [-0.17, 0.12, -0.23, 0.21][i % 4];
        if (clock.advance(first, now, 30) !== null) shown[0].push(i);
        if (i >= 7 && clock.advance(second, now, 30) !== null) shown[1].push(i);
    }
    const union = new Set([...shown[0], ...shown[1]]);
    assert(Math.abs(shown[0].length - 180) <= 1 && Math.abs(shown[1].length - 177) <= 1);
    assert(union.size <= shown[0].length + 1, "the later task must join the first task's frames");
});
