"use strict";
// A save requested while an earlier write is still on its way (slow internet table) must not
// send the same document again; documents changed meanwhile still go out.
const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

require(path.join(__dirname, "..", "modules", "adventures", "persistence", "snapshot-writer.js"));

function harness() {
    const state = { characters: { list: ["a"] }, story: { day: 1 } };
    const baseline = { characters: JSON.stringify({ list: [] }), story: JSON.stringify({ day: 1 }) };
    const writes = [];
    let queue = Promise.resolve();
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    const owner = { folder: "Yol", adventureId: "yol" };
    const port = {
        capture: () => owner,
        isCurrent: () => true,
        prepare() {},
        baselineReady: () => true,
        captureBaseline() {},
        recordViews() {},
        metadata: () => ({}),
        domains: () => ({ characters: { path: "characters", value: state.characters }, story: { path: "story", value: state.story } }),
        clone: (value) => JSON.parse(JSON.stringify(value)),
        fingerprint: (key, snapshot) => JSON.stringify(snapshot),
        baselineGet: (key) => baseline[key],
        baselineSet: (key, value) => (baseline[key] = value),
        documentKey: (documentPath) => documentPath,
        write: async (folder, documents) => {
            writes.push(documents.map((doc) => doc.key));
            if (writes.length === 1) await gate;
        },
        queue: () => queue,
        setQueue: (next) => (queue = next),
    };
    return { persist: globalThis.AlekrythaeSnapshotWriter.create(port), state, writes, release };
}

test("snapshot writer: a save queued behind a slow write skips what that write stored", async () => {
    const { persist, state, writes, release } = harness();
    const first = persist("düzenleme");
    await new Promise((resolve) => setImmediate(resolve));
    const second = persist("tekrar");
    state.story = { day: 2 };
    const third = persist("hikâye");
    release();
    assert.deepEqual(await first, ["characters"]);
    assert.deepEqual(await second, [], "already stored by the first write");
    assert.deepEqual(await third, ["story"], "a document changed meanwhile still goes out");
    assert.deepEqual(writes, [["characters"], ["story"]]);
});
