"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
function harness() {
    const root = new EventTarget(), document = new EventTarget(), audio = new EventTarget();
    const played = [], subscriptions = new Map(), invalidations = new Set();
    let lifecycle;
    audio.src = "";
    audio.paused = true;
    audio.pause = () => { audio.paused = true; };
    audio.removeAttribute = () => { audio.src = ""; };
    audio.load = () => {};
    audio.play = async () => { played.push(audio.src); audio.paused = false; };
    root.Alekrythae = { registerModule: module => { lifecycle = module; } };
    const context = vm.createContext({ window: root, AbortController });
    for (const name of ["voice-playback.js", "voice-lifecycle.module.js"])
        vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../modules/application/audio", name), "utf8"), context);
    const voice = root.AlekrythaeVoicePlayback.create({ audio, document, window: root, onInvalidate(callback) {
        invalidations.add(callback);
        return () => invalidations.delete(callback);
    } });
    root.__ALEK_VOICE__ = voice;
    lifecycle.start({ eventBus: { on(name, callback) {
        subscriptions.set(name, callback);
        return () => subscriptions.delete(name);
    } } });
    return { root, document, audio, played, voice, subscriptions, invalidations, lifecycle };
}
test("MV speech stops on map/inventory opening, hidden page, real window blur and Tavern view changes", async () => {
    const h = harness();
    for (const trigger of [
        () => h.subscriptions.get("joa:opened")(),
        () => h.subscriptions.get("joa:inventory-opened")(),
        () => { h.document.hidden = true; h.document.dispatchEvent(new Event("visibilitychange")); },
        () => h.root.dispatchEvent(new Event("blur")),
        () => h.root.dispatchEvent(new Event("alek:view-changed")),
        () => h.subscriptions.get("app:suspended")()
    ]) {
        h.document.hidden = false;
        assert.equal(await h.voice.play("Assets/mv-voice/MV8.mp3"), true);
        trigger();
        assert.equal(h.audio.paused, true);
        assert.equal(h.audio.src, "");
    }
    h.lifecycle.stop();
    assert.equal(h.subscriptions.size, 0);
    assert.equal(h.root.__ALEK_VOICE__, undefined);
});
test("late VoiceBridge responses cannot play after navigation or replace a newer explicit voice", async () => {
    const h = harness();
    let finish, signal;
    const pending = h.voice.play(value => { signal = value; return new Promise(resolve => { finish = resolve; }); });
    h.root.dispatchEvent(new Event("alek:view-changed"));
    assert.equal(signal.aborted, true);
    await h.voice.play("Assets/mv-voice/MV19.mp3");
    finish("late-voice.wav");
    assert.equal(await pending, false);
    assert.deepEqual(h.played, ["Assets/mv-voice/MV19.mp3"]);
    assert.equal(h.audio.paused, false);
    assert.equal(h.audio.src, "Assets/mv-voice/MV19.mp3");
    h.lifecycle.stop();
});
test("session changes and hidden pages reject voice, completion cleans speaking UI, disposal never revives it", async () => {
    const h = harness();
    assert.equal(await h.voice.play("wrong-session.mp3", { current: () => false }), false);
    h.document.hidden = true;
    assert.equal(await h.voice.play("hidden.mp3"), false);
    h.document.hidden = false;
    let started = 0, finished = 0;
    await h.voice.play("explicit.mp3", { started: () => started++, finished: () => finished++ });
    h.audio.dispatchEvent(new Event("ended"));
    assert.equal(started, 1);
    assert.equal(finished, 1);
    assert.equal(h.audio.src, "");
    h.lifecycle.stop();
    assert.equal(await h.voice.play("disposed.mp3"), false);
});
test("changing adventures stops an ongoing voice immediately and releases its session invalidation", async () => {
    const h = harness();
    await h.voice.play("explicit.mp3");
    assert.equal(h.invalidations.size, 1);
    for (const invalidate of [...h.invalidations]) invalidate();
    assert.equal(h.audio.paused, true);
    assert.equal(h.audio.src, "");
    assert.equal(h.invalidations.size, 0);
    h.lifecycle.stop();
});
