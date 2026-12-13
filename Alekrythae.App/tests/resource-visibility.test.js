"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const { parseHTML } = require("linkedom");
test("decorative canvases remain visible; paused scopes stop and resume with explicit renderer notifications", async () => {
    const { document, Element, Document } = parseHTML('<html><head></head><body><section><canvas aria-hidden="true"></canvas></section></body></html>');
    let module; const events = [], frames = [];
    const context = { document, Element, Document, innerHeight: 1000, innerWidth: 1000,
        Alekrythae: { registerModule: value => { module = value; } },
        getComputedStyle: () => ({ display: "block", visibility: "visible" }),
        requestAnimationFrame: callback => { frames.push(callback); },
        MutationObserver: class { observe() {} disconnect() {} },
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
        dispatchEvent: event => events.push(event), addEventListener() {}, removeEventListener() {},
    };
    context.window = context; document.hidden = false;
    vm.runInNewContext(fs.readFileSync(require.resolve("../modules/application/resource-governor.module.js"), "utf8"), context);
    await module.start({ eventBus: { on: () => () => {}, emit() {} } });
    const canvas = document.querySelector("canvas"), scope = canvas.parentElement;
    canvas.getBoundingClientRect = () => ({ top: 10, left: 10, bottom: 110, right: 110, width: 100, height: 100 });
    const governor = context.__ALEK_RESOURCE_GOVERNOR__;
    assert.equal(governor.canRun(canvas), true);
    governor.pauseScope(scope); assert.equal(governor.canRun(canvas), false);
    governor.resumeScope(scope); assert.equal(governor.canRun(canvas), true);
    scope.hidden = true; assert.equal(governor.canRun(canvas), false);
    assert.equal(events.filter(event => event.type === "alek:render-scope").length, 2);
    await module.stop();
});
