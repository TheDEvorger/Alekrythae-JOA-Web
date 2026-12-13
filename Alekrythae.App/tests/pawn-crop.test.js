"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const context = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../modules/character-sheet/portrait/pawn-crop.js"), "utf8"), context);
const crop = context.window.AlekrythaePawnCrop;
test("top and left edges survive normalization and use identical editor/map style", () => {
    assert.equal(crop.normalize(null).x, 50);
    assert.equal(crop.normalize({ x: 0, y: 0, scale: 1.13 }).y, 0);
    assert.match(crop.style({ x: 25, y: 0, scale: 1.13 }), /--crop-y:0%/);
    assert.match(crop.style({ x: 25, y: 0, scale: 1.13 }), /--crop-top:0%/);
});
test("portrait and zoomed square drag follow the pointer by the actual image overflow", () => {
    for (const image of [{ width: 400, height: 800 }, { width: 800, height: 400 }, { width: 500, height: 500 }]) {
        const start = { x: 50, y: 50, scale: 2 }, box = { width: 400, height: 400 };
        const result = crop.drag(start, 20, -30, box, image);
        const ratio = image.width / image.height;
        assert(Math.abs((start.x - result.x) / 100 * 400 * (2 * Math.max(1, ratio) - 1) - 20) < .0001);
        assert(Math.abs((start.y - result.y) / 100 * 400 * (2 * Math.max(1, 1 / ratio) - 1) + 30) < .0001);
    }
});
