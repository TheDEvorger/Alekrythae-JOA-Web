"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
async function harness(storage = new Map(), disk = new Map(), files = ["3 Song.ogg", "1 Song.ogg", "2 Song.ogg"]) {
    const root = new EventTarget(), document = new EventTarget();
    let module, audio;
    class Audio extends EventTarget {
        constructor() {
            super(); audio = this; this.currentTime = 0; this.duration = 300; this.readyState = 0;
            this.volume = 1; this.style = {}; this.src = "";
        }
        setAttribute() {}
        removeAttribute() { this.src = ""; }
        load() { this.currentTime = 0; this.readyState = 0; }
        metadata() { this.readyState = 1; this.dispatchEvent(new Event("loadedmetadata")); }
        async play() { this.paused = false; this.dispatchEvent(new Event("playing")); }
        pause() { this.paused = true; this.dispatchEvent(new Event("pause")); }
        remove() {}
    }
    Object.assign(root, {
        localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
        __alekList: async () => ({ items: files.map(name => ({ name, type: "file" })) }),
        __alekReadText: async file => ({ ok: disk.has(file), content: disk.get(file) }),
        __alekMkdir: async () => ({ ok: true }),
        __alekWriteText: async (file, value) => { disk.set(file, value); return { ok: true }; },
        Alekrythae: { registerModule: value => { module = value; } }
    });
    document.body = { appendChild() {} };
    const context = vm.createContext({ window: root, document, Audio, console });
    for (const file of ["music/checkpoint.js", "music.module.js"])
        vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../modules/application", file), "utf8"), context);
    await module.start({ eventBus: { emit() {} } });
    return { root, document, module, audio, storage, disk, player: root.__ALEK_MUSIC__ };
}
test("closing and reopening resumes the exact playlist file and playback time; the last file loops", async () => {
    const h = await harness();
    await h.player.next();
    h.audio.metadata(); h.audio.currentTime = 127.625;
    h.root.dispatchEvent(new Event("pagehide"));
    await h.module.stop();
    const reopened = await harness(h.storage, h.disk);
    assert.equal(reopened.player.current(), "2 Song.ogg");
    reopened.audio.metadata();
    assert.equal(reopened.audio.currentTime, 127.625);
    await reopened.player.next();
    assert.equal(reopened.player.current(), "3 Song.ogg");
    reopened.audio.dispatchEvent(new Event("ended"));
    await Promise.resolve();
    assert.equal(reopened.player.current(), "1 Song.ogg");
    assert.equal(reopened.audio.currentTime, 0);
    await reopened.module.stop();
});
test("disk checkpoint restores when browser storage is empty and preserves time before metadata loads", async () => {
    const h = await harness();
    await h.player.next(); h.audio.metadata(); h.audio.currentTime = 71.5;
    await h.module.stop();
    const waiting = await harness(new Map(), h.disk);
    await waiting.module.stop();
    const reopened = await harness(new Map(), waiting.disk);
    reopened.audio.metadata();
    assert.equal(reopened.player.current(), "2 Song.ogg");
    assert.equal(reopened.audio.currentTime, 71.5);
    await reopened.module.stop();
});
test("an entirely broken playlist stops after one traversal", async () => {
    const h = await harness();
    // Browser emits error without a successful playing event for an unsupported file.
    h.audio.play = async () => { throw new Error("unsupported"); };
    for (let i = 0; i < 5; i++) h.audio.dispatchEvent(new Event("error"));
    assert.equal(h.player.current(), "3 Song.ogg");
    await h.module.stop();
});
test("background music rejects MV speech clips and pauses the independent legacy Bard before playing", async () => {
    const h = await harness(new Map(), new Map(), ["MV1.mp3", "mv240.ogg", "2 Song.ogg", "1 Song.mp3", "notes.txt"]);
    assert.deepEqual(Array.from(h.player.files()), ["1 Song.mp3", "2 Song.ogg"]);
    let bardPaused = false;
    h.root.__ALEK_BARD__ = { pause: () => { bardPaused = true; } };
    h.audio.play = async () => { assert.equal(bardPaused, true); };
    assert.equal(await h.player.play(), true);
    await h.module.stop();
});
test("another audible medium takes audio focus: music pauses, then resumes where it stopped", async () => {
    const h = await harness();
    await h.player.next();
    h.audio.metadata(); h.audio.currentTime = 42;
    assert.equal(h.audio.paused, false);
    const voice = new EventTarget();
    Object.assign(voice, { play() {}, muted: false, volume: 1 });
    h.document.dispatchEvent(Object.assign(new Event("play"), {}));
    const fire = (type, target) => { const e = new Event(type); Object.defineProperty(e, "target", { value: target }); h.document.dispatchEvent(e); };
    fire("play", voice);
    assert.equal(h.audio.paused, true, "Meggy's voice or the Ozan pauses the music");
    const muted = Object.assign(new EventTarget(), { play() {}, muted: true, volume: 1 });
    fire("play", muted); fire("ended", muted);
    assert.equal(h.audio.paused, true, "a muted video does not change focus");
    fire("ended", voice);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(h.audio.paused, false, "music resumes after the other medium ends");
    await h.module.stop();
});

test("MV speech filenames remain excluded after copies, whitespace and path-shaped bridge entries", async () => {
    const h = await harness(new Map(), new Map(), [" MV1.mp3", "MV 002.mp3", "mv-003 (copy).ogg",
        "MV240 (1).mp3", "Assets/mv-voice/MV7.mp3", "mv%38.mp3", "MV Sunset.mp3", "1 Song.mp3"]);
    assert.deepEqual(Array.from(h.player.files()), ["1 Song.mp3", "MV Sunset.mp3"]);
    await h.module.stop();
});

test("activation and playlist changes cannot restart music over an active voice or video", async () => {
    const h = await harness();
    const fire = (type, target) => { const e = new Event(type); Object.defineProperty(e, "target", { value: target }); h.document.dispatchEvent(e); };
    const voice = { play() {}, muted: false, volume: 1 }, video = { play() {}, muted: false, volume: 1 };
    fire("play", voice);
    h.document.dispatchEvent(new Event("pointerdown"));
    assert.notEqual(h.audio.paused, false, "the first gesture must respect existing audio focus");
    assert.equal(await h.player.next(), false);
    assert.notEqual(h.audio.paused, false);
    fire("play", video); fire("ended", voice);
    await Promise.resolve();
    assert.notEqual(h.audio.paused, false, "the video still owns focus");
    fire("ended", video);
    await Promise.resolve();
    assert.equal(h.audio.paused, false);
    assert.equal(h.player.current(), "2 Song.ogg");
    await h.module.stop();
});

test("manual music pause while voice owns focus prevents automatic resumption", async () => {
    const h = await harness();
    await h.player.play();
    const fire = (type, target) => { const e = new Event(type); Object.defineProperty(e, "target", { value: target }); h.document.dispatchEvent(e); };
    const voice = { play() {}, muted: false, volume: 1 };
    fire("play", voice);
    h.player.pause();
    fire("ended", voice);
    await Promise.resolve();
    assert.equal(h.audio.paused, true);
    await h.module.stop();
});
