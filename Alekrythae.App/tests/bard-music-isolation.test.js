"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const legacy = fs.readFileSync(path.resolve(__dirname, "../legacy/legacy-app.js"), "utf8");
function harness() {
    const pending = new Map(), played = [], attributes = new Map();
    const runtime = { list: ["first.ogg", "second.ogg"], state: { idx: 0, time: 0, playing: true, volume: .7 } };
    const audio = { src: "", paused: true, currentTime: 0, volume: 1,
        pause() { this.paused = true; }, load() {}, removeAttribute: name => attributes.delete(name),
        getAttribute: name => attributes.get(name), setAttribute: (name, value) => attributes.set(name, value),
        addEventListener() {}, async play() { this.paused = false; played.push(this.src); } };
    let musicPauses = 0;
    const window = { __ALEK_MUSIC__: { pause: () => musicPauses++ } };
    const context = vm.createContext({ window, audioPlayer: audio, console,
        getActiveBardRuntime: () => runtime, mirrorActiveBardToLegacy() {},
        snapshotActiveBard: () => { runtime.state.playing = !audio.paused; },
        clamp: (value, min, max) => Math.max(min, Math.min(max, value)), isLinkedMediaRef: () => false,
        resolveMediaPathUrl: file => new Promise(resolve => pending.set(file, resolve)) });
    const start = legacy.indexOf("        window.__ALEK_BARD__=Object.freeze(");
    const end = legacy.indexOf("        const activateMediaTarget =", start);
    assert(start >= 0 && end > start, "production Bard composition is present");
    vm.runInContext("let bardPlaybackToken=0,suppressAudioStateEvents=false;\n" + legacy.slice(start, end) +
        "\nwindow.playLegacyBard=playMusicLogic;", context);
    return { window, runtime, audio, played, pending, musicPauses: () => musicPauses };
}
test("starting global music invalidates a pending Bard media lookup before it can restart its audio", async () => {
    const h = harness();
    const pending = h.window.playLegacyBard();
    h.window.__ALEK_BARD__.pause();
    h.pending.get("first.ogg")("first-url");
    assert.equal(await pending, false);
    assert.deepEqual(h.played, []);
    assert.equal(h.runtime.state.playing, false);
});
test("a late older Bard lookup cannot replace the newer explicit track", async () => {
    const h = harness();
    const first = h.window.playLegacyBard();
    h.runtime.state.idx = 1;
    const second = h.window.playLegacyBard();
    h.pending.get("second.ogg")("second-url");
    assert.equal(await second, true);
    h.pending.get("first.ogg")("first-url");
    assert.equal(await first, false);
    assert.deepEqual(h.played, ["second-url"]);
    assert.equal(h.audio.src, "second-url");
});
test("an explicit legacy Bard play pauses global background music and keeps its own volume", async () => {
    const h = harness();
    const pending = h.window.playLegacyBard();
    h.pending.get("first.ogg")("first-url");
    assert.equal(await pending, true);
    assert.equal(h.musicPauses(), 1);
    assert.equal(h.audio.volume, .7);
});
