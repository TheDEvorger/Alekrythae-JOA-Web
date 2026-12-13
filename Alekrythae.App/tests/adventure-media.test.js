"use strict";
const assert = require("node:assert/strict"),
    test = require("node:test");
const { legacyHarness, deferred } = require("./helpers/adventure-session");

function fixture() {
    const h = legacyHarness(),
        picked = deferred(),
        calls = [],
        applied = [],
        errors = [];
    Object.assign(h.ctx, {
        DATA_PATHS: { media: "Games/A/Media" },
        pickLinkedMedia: () => picked.promise,
        isAbsoluteExternalPath: () => true,
        safeMediaFileName: (path) => path,
        getDynamicUrl: (path) => path,
        __alekMkdir: async (path) => calls.push(["mkdir", path]),
        fetch: async (path) => {
            calls.push(["fetch", path]);
            return { ok: true, arrayBuffer: async () => "bytes" };
        },
        app: { vault: { createBinary: async (path, bytes) => calls.push(["write", path, bytes]) } },
        console: { error: (error) => errors.push(error) },
    });
    h.init("showCustomImagePicker");
    return {
        ...h,
        picked,
        calls,
        applied,
        errors,
        start: (options) => h.ctx.showCustomImagePicker("avatar", (path) => applied.push(path), options),
    };
}

test("real media picker discards an old native selection after A-B-A before reading or copying", async () => {
    const h = fixture(),
        pending = h.start();
    h.switchTo("B");
    h.ctx.DATA_PATHS.media = "Games/B/Media";
    h.switchTo("A");
    h.picked.resolve(["old.png"]);
    assert.equal(await pending, false);
    assert.deepEqual(h.calls, []);
    assert.deepEqual(h.applied, []);
    assert.equal(h.notices.length, 0);
});

test("media target and bucket are captured before picking; scalar and multiple results keep their shape", async () => {
    for (const multiple of [false, true]) {
        const h = fixture(),
            options = { multiple, mediaBase: "Games/Cover/Media", bucket: "Covers" };
        const pending = h.start(options);
        options.mediaBase = "Games/Wrong/Media";
        options.bucket = "Wrong";
        h.ctx.DATA_PATHS.media = "Games/B/Media";
        h.picked.resolve(multiple ? ["one.png", "two.png"] : ["one.png"]);
        assert.equal(await pending, true);
        const writes = h.calls.filter(([kind]) => kind === "write");
        assert.equal(writes.length, multiple ? 2 : 1);
        for (const [, path] of writes) assert.match(path, /^Games\/Cover\/Media\/Covers\//);
        assert.equal(Array.isArray(h.applied[0]), multiple);
    }
});

test("load or folder mutation waits for an in-flight copy; callbacks can use the same queue", async () => {
    const h = fixture(),
        entered = deferred(),
        writing = deferred(),
        order = [];
    h.ctx.app.vault.createBinary = async () => {
        order.push("write");
        entered.resolve();
        await writing.promise;
        order.push("written");
    };
    const pending = h.start();
    h.picked.resolve(["one.png"]);
    await entered.promise;
    const loading = h.ctx.joaSession.transition(() => {
        order.push("load");
        h.switchTo("B");
    });
    await Promise.resolve();
    assert.deepEqual(order, ["write"]);
    writing.resolve();
    await Promise.all([pending, loading]);
    assert.deepEqual(order, ["write", "written", "load"]);
    assert.equal(h.applied.length, 0);
    const fresh = h.ctx.showCustomImagePicker("avatar", () => h.ctx.joaSession.transition(() => order.push("cover")));
    assert.equal(await fresh, true);
    assert.equal(order.at(-1), "cover");
});

test("forced invalidation at each copy await stops remaining files, callbacks and stale errors", async () => {
    for (const stage of ["mkdir", "fetch", "bytes", "write"]) {
        for (const fail of [false, true]) {
            const h = fixture(),
                gate = deferred(),
                entered = deferred();
            const pause = () => {
                entered.resolve();
                return gate.promise;
            };
            if (stage === "mkdir") h.ctx.__alekMkdir = pause;
            if (stage === "fetch") h.ctx.fetch = pause;
            if (stage === "bytes") h.ctx.fetch = async () => ({ ok: true, arrayBuffer: pause });
            if (stage === "write") h.ctx.app.vault.createBinary = pause;
            const pending = h.start({ multiple: true });
            h.picked.resolve(["old.png", "later.png"]);
            await entered.promise;
            h.switchTo("B");
            h.switchTo("A");
            if (fail) gate.reject(Error(stage));
            else gate.resolve(stage === "fetch" ? { ok: true, arrayBuffer: async () => "bytes" } : "bytes");
            assert.equal(await pending, false, stage);
            assert.equal(h.applied.length, 0);
            assert.equal(h.errors.length, 0);
            assert.equal(h.notices.length, 0);
            assert(!h.calls.some((call) => String(call[1]).includes("later.png")));
        }
    }
});

test("cancelled choice and failed copy never invoke the callback; failure releases the queue", async () => {
    const h = fixture(),
        cancelled = h.start();
    h.picked.resolve([]);
    assert.equal(await cancelled, false);
    h.ctx.pickLinkedMedia = async () => ["bad.png"];
    h.ctx.app.vault.createBinary = async () => {
        throw Error("disk full");
    };
    assert.equal(await h.start(), false);
    assert.equal(h.applied.length, 0);
    assert.equal(h.errors.length, 1);
    assert.match(h.notices.at(-1), /disk full/);
    assert.equal(await h.ctx.joaSession.transition(() => "recovered"), "recovered");
});
