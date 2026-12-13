"use strict";
const assert = require("node:assert/strict"),
    test = require("node:test");
const { loadingHarness } = require("./helpers/adventure-loading");
const { deferred } = require("./helpers/adventure-session");

for (const fail of [false, true]) {
    test(`actual legacy loads serialize their reads and recover after ${fail ? "failed" : "completed"} loading`, async () => {
        const gate = deferred(),
            started = deferred();
        const h = loadingHarness(async (path) => {
            if (path === "B/journey") {
                started.resolve();
                await gate.promise;
                if (fail) throw Error("read B failed");
            }
            return { source: path };
        });
        h.ctx.adventureRegistry.adventures.push({ id: "B", folder: "B" }, { id: "C", folder: "C" });
        const first = h.ctx.loadAdventureRuntime({ id: "B", folder: "B" }, { persistCurrent: false, notice: false });
        const second = h.ctx.loadAdventureRuntime({ id: "C", folder: "C" }, { persistCurrent: false, notice: false });
        await started.promise;
        assert.equal(h.ctx.activeAdventure.id, "A");
        assert.equal(h.ctx.joaSession.capture().ready, false);
        assert.equal(await h.ctx.saveToDB(null), false);
        assert(!h.log.some((entry) => entry.includes("C")));
        gate.resolve();
        if (fail) await assert.rejects(first, /read B failed/);
        else assert.equal(await first, true);
        assert.equal(await second, true);
        assert.equal(h.ctx.storyData.source, "C/journey");
        assert.equal(h.ctx.characterData.source, "C/characters");
        assert.equal(h.ctx.specialData.source, "C/special");
        assert.equal(h.ctx.joaSession.capture().ready, true);
        assert.equal(h.ctx.joaSession.capture().generation, 2);
        assert.equal(h.log.at(-1), "render:C");
        const cReads = h.log.filter((entry) => entry.startsWith("read:C/"));
        assert.equal(cReads.length, 7);
        await h.ctx.resetRuntimeWithoutAdventure();
        assert.equal(h.ctx.activeAdventure, null);
        assert.equal(h.ctx.joaSession.isCurrent(h.ctx.joaSession.capture()), false);
    });
}

test("actual load drains already queued writes before changing active identity or reading its destination", async () => {
    const h = loadingHarness(async (path) => ({ source: path })),
        gate = deferred(),
        closed = deferred();
    h.ctx.__alekPersistenceQueue = gate.promise;
    h.ctx.__alekQuiescePrimarySurfacesForAdventure = async () => closed.resolve();
    h.ctx.adventureRegistry.adventures.push({ id: "B", folder: "B" });
    const loading = h.ctx.loadAdventureRuntime({ id: "B", folder: "B" }, { persistCurrent: false, notice: false });
    await closed.promise;
    await Promise.resolve();
    assert.equal(h.ctx.activeAdventure.id, "A");
    assert.deepEqual(h.log, []);
    gate.resolve();
    assert.equal(await loading, true);
    assert.equal(h.ctx.activeAdventure.id, "B");
});

const roots = [
    "story",
    "character",
    "location",
    "group",
    "mount",
    "forgotten",
    "special",
    "map",
    "tide",
    "lore",
    "reverie",
    "mapLibrary",
    "harmonizer",
];
for (const failure of [
    "seed",
    "journey",
    "characters",
    "locations",
    "groups",
    "mounts",
    "forgotten",
    "special",
    "normalize",
    "baseline",
    "repair",
    "registry",
]) {
    test(`failed ${failure} restores the complete previous runtime and can retry`, async () => {
        let failing = true;
        const h = loadingHarness(async (path) => {
                if (failing && path === `B/${failure}`) throw Error("injected failure");
                return { source: path };
            }),
            c = h.ctx;
        const fail = () => {
            if (failing) throw Error("injected failure");
        };
        if (failure === "seed")
            c.seedAdventureFolder = async (target) => {
                target.cover = "new.png";
                fail();
            };
        if (failure === "normalize") c.normalizeMapRealms = fail;
        if (failure === "baseline")
            c.captureDataPersistenceBaseline = () => {
                c.__dataBaseline.clear();
                c.__dataBaselineAdventureId = "B";
                fail();
            };
        if (failure === "repair") {
            c.ensureAlekrythaSpeciesCards = () => true;
            c.joaDocumentStore.writeBatch = async () => fail();
        }
        if (failure === "registry") c.writeAdventureRegistry = async () => fail();
        const previous = roots.map((key) => c[`${key}Data`]),
            active = c.activeAdventure,
            state = c.currentState,
            characters = c.mergedCharacters,
            paths = { ...c.DATA_PATHS },
            notes = c.journeyNotes,
            files = c.allSaveFiles,
            owner = c.joaSession.capture();
        c.__dataBaseline.set("story", "A-baseline");
        c.__dataBaselineReady = true;
        c.journeySelected.add("A-selection");
        c.__characterUiState.set("A-character", "open");
        const target = { id: "B", folder: "B", cover: "old.png" };
        c.adventureRegistry.adventures.push(target);
        await assert.rejects(c.loadAdventureRuntime(target, { persistCurrent: false }), /injected failure/);
        roots.forEach((key, index) => assert.equal(c[`${key}Data`], previous[index], key));
        assert.equal(c.activeAdventure, active);
        assert.equal(c.currentState, state);
        assert.equal(c.mergedCharacters, characters);
        assert.deepEqual(c.DATA_PATHS, paths);
        assert.equal(c.activeJourneyPath, "A/journey");
        assert.equal(c.activeSavePath, "A/journey");
        assert.equal(c.journeyNotes, notes);
        assert.equal(c.allSaveFiles, files);
        assert.equal(c.adventureRegistry.activeId, "A");
        assert.equal(c.adventureManagerSelectionId, "A");
        assert.equal(c.__dataBaseline.get("story"), "A-baseline");
        assert.equal(c.__dataBaselineAdventureId, "A");
        assert.equal(c.__dataBaselineReady, true);
        assert(c.journeySelected.has("A-selection"));
        assert.equal(c.__characterUiState.get("A-character"), "open");
        assert.equal(target.cover, "old.png");
        assert.equal(h.notices.length, 0);
        assert.equal(c.joaSession.capture().ready, true);
        assert.equal(c.joaSession.isCurrent(owner), false, "old callbacks must stay invalid after rollback");
        failing = false;
        assert.equal(await c.loadAdventureRuntime(target, { persistCurrent: false, notice: false }), true);
        assert.equal(c.activeAdventure, target);
        assert.equal(c.specialData.source, "B/special");
        assert.equal(c.adventureRegistry.activeId, "B");
    });
}

test("canonical repair is one batch and registry activation waits for it", async () => {
    const h = loadingHarness(async (path) => ({ source: path })),
        c = h.ctx,
        gate = deferred(),
        started = deferred();
    c.ensureAlekrythaSpeciesCards = () => true;
    let batch, registry;
    c.joaDocumentStore.writeBatch = async (folder, jobs) => {
        batch = { folder, jobs };
        started.resolve();
        await gate.promise;
    };
    c.writeAdventureRegistry = async (value) => {
        registry = value;
    };
    const target = { id: "B", folder: "B", cover: "old.png" };
    c.adventureRegistry.adventures.push(target);
    c.seedAdventureFolder = async (record) => {
        record.cover = "prepared.png";
    };
    const loading = c.loadAdventureRuntime(target, { persistCurrent: false });
    await started.promise;
    assert.equal(c.adventureRegistry.activeId, "A");
    assert.equal(registry, undefined);
    assert.equal(target.cover, "old.png");
    assert.equal(await c.saveToDB(null), false);
    assert.equal(batch.folder, "B");
    assert.deepEqual(
        Array.from(batch.jobs, (job) => job.key),
        ["B/journey", "B/groups", "B/characters", "B/special"],
    );
    gate.resolve();
    await loading;
    assert.equal(registry.activeId, "B");
    assert.equal(registry.adventures[1].cover, "prepared.png");
    assert.equal(c.activeAdventure, target);
    assert.equal(target.cover, "prepared.png");
    assert.equal(h.notices.length, 1);
});

test("presentation failure after registry commit keeps the committed identity ready", async () => {
    const h = loadingHarness(async (path) => ({ source: path })),
        c = h.ctx;
    c.renderV2 = async () => {
        throw Error("view failed");
    };
    c.adventureRegistry.adventures.push({ id: "B", folder: "B" });
    await assert.rejects(c.loadAdventureRuntime({ id: "B", folder: "B" }, { persistCurrent: false }), /view failed/);
    assert.equal(c.adventureRegistry.activeId, "B");
    assert.equal(c.activeAdventure.id, "B");
    assert.equal(c.joaSession.capture().ready, true);
    assert.equal(c.storyData.source, "B/journey");
    assert.equal(h.notices.length, 0);
});
