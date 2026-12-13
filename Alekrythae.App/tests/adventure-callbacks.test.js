"use strict";
const assert = require("node:assert/strict"),
    test = require("node:test");
const { legacyHarness, deferred } = require("./helpers/adventure-session");

function archiveFixture() {
    const h = legacyHarness(),
        removed = [],
        callbacks = [],
        rendered = [];
    const record = { type: "character", entity: { id: 100, name: "A" } };
    Object.assign(h.ctx, {
        entityFromSpatialKey: () => record,
        collectJourneySubtreeKeys: (keys) => keys,
        fullNameOf: (entity) => entity.name,
        makeId: (prefix) => prefix,
        entityContainerKey: () => "root",
        removeEntityByRecord: (entry) => removed.push(entry),
        forgottenData: { entries: [] },
        journeySelected: new Set(),
        currentJourneyContainerKey: "root",
        renderJourney: () => rendered.push(true),
        showAlekrythaePasswordModal: (callback) => callbacks.push(callback),
    });
    h.init("archiveJourneyKeys");
    return { ...h, removed, callbacks, rendered, record };
}

test("legacy archive confirmation cannot archive same-ID cards in B or after returning to A", async () => {
    const h = archiveFixture();
    assert.equal(h.ctx.archiveJourneyKeys(["character:100"]), true);
    h.switchTo("B");
    h.switchTo("A");
    h.record.entity.name = "new A";
    assert.equal(await h.callbacks[0](), false);
    assert.equal(h.removed.length, 0);
    assert.equal(h.ctx.forgottenData.entries.length, 0);
    assert.equal(h.writes.length, 0);
    assert.equal(await h.ctx.archiveJourneyKeys(["character:100"], { confirmed: true }), true);
    assert.equal(h.removed.length, 1);
    assert.equal(h.ctx.forgottenData.entries[0].name, "new A");
});

test("late archive save does not render or call the old completion in a new adventure", async () => {
    const h = archiveFixture(),
        gate = deferred();
    let completion = 0;
    h.ctx.saveToDB = () => gate.promise;
    const pending = h.ctx.archiveJourneyKeys(["character:100"], { confirmed: true, onArchived: () => completion++ });
    h.switchTo("B");
    h.ctx.forgottenData = { entries: [] };
    gate.resolve(true);
    assert.equal(await pending, false);
    assert.equal(h.ctx.forgottenData.entries.length, 0);
    assert.equal(h.rendered.length, 0);
    assert.equal(completion, 0);
    assert.equal(h.notices.length, 0);
});

function imageFixture() {
    const h = legacyHarness(),
        choices = [],
        prepared = [],
        updates = [];
    Object.assign(h.ctx, {
        __alekTavernImagePickerBusy: false,
        __alekTavernPendingImage: null,
        chooseTavernImageFile: () => {
            const gate = deferred();
            choices.push(gate);
            return gate.promise;
        },
        prepareTavernImage: async (file) => {
            prepared.push(file);
            return { dataUrl: file };
        },
        syncTavernPendingImageUi: () => updates.push(true),
        v2Content: { querySelector: () => null },
    });
    h.init("selectTavernImage");
    return { ...h, choices, prepared, updates };
}

test("old image choice cannot clear a new picker or put media into another visit", async () => {
    const h = imageFixture(),
        old = h.ctx.selectTavernImage();
    h.switchTo("B");
    h.switchTo("A");
    const fresh = h.ctx.selectTavernImage(),
        busy = h.ctx.__alekTavernImagePickerBusy;
    h.choices[0].resolve("old");
    assert.equal(await old, false);
    assert.equal(h.ctx.__alekTavernImagePickerBusy, busy);
    assert.equal(await h.ctx.selectTavernImage(), false);
    assert.equal(h.prepared.length, 0);
    h.choices[1].resolve("fresh");
    assert.equal(await fresh, true);
    assert.equal(h.ctx.__alekTavernPendingImage.dataUrl, "fresh");
    assert.equal(h.updates.length, 1);
    assert.equal(h.ctx.__alekTavernImagePickerBusy, false);
});

test("image decoding completion and errors are discarded after transition", async () => {
    for (const fail of [false, true]) {
        const h = imageFixture(),
            gate = deferred(),
            entered = deferred();
        h.ctx.prepareTavernImage = () => {
            entered.resolve();
            return gate.promise;
        };
        const pending = h.ctx.selectTavernImage();
        h.choices[0].resolve("old");
        await entered.promise;
        h.switchTo("B");
        if (fail) gate.reject(Error("decoder"));
        else gate.resolve({ dataUrl: "old" });
        assert.equal(await pending, false);
        assert.equal(h.ctx.__alekTavernPendingImage, null);
        assert.equal(h.updates.length, 0);
        assert.equal(h.notices.length, 0);
    }
});

test("queued character-sheet frames reject A-B-A but still open a current card", () => {
    const h = legacyHarness(),
        frames = [],
        opened = [];
    Object.assign(h.ctx, {
        joaRecordFromKey: (key) => ({ key }),
        requestAnimationFrame: (run) => frames.push(run),
        openUnifiedEntityDetail: (record) => opened.push(record.key),
    });
    h.bridge.openJoAEntitySheet("same");
    frames.shift()();
    h.switchTo("B");
    h.switchTo("A");
    frames.shift()();
    assert.equal(opened.length, 0);
    h.bridge.openJoAEntitySheet("current");
    frames.shift()();
    frames.shift()();
    assert.deepEqual(opened, ["current"]);
});

test("Tavern join and toggle return failure for failed writes and replaced sessions", async () => {
    for (const action of ["addEntityToTavern", "toggleEntityOnTavernStage"]) {
        for (const stale of [false, true]) {
            const h = legacyHarness(),
                gate = deferred(),
                day = { speakerIds: action.startsWith("toggle") ? [100] : [] };
            Object.assign(h.ctx, {
                characterCanJoinMeggyDialogue: () => true,
                fullNameOf: () => "A",
                ensureSelectedDate: () => ({}),
                getCalendarDay: () => day,
                storyData: { calendar: {} },
                saveToDB: () => gate.promise,
            });
            h.init(action);
            const pending = h.ctx[action]({ id: 100 });
            if (stale) h.switchTo("B");
            gate.resolve(stale);
            const result = await pending;
            assert.equal(action.startsWith("toggle") ? result.ok : result, false);
        }
    }
});

test("stale Tavern message callback returns before reading the new adventure", async () => {
    const h = legacyHarness(),
        owner = h.ctx.joaSession.capture();
    h.init("appendStoryMessage");
    h.switchTo("B");
    h.switchTo("A");
    assert.equal(await h.ctx.appendStoryMessage("character", { id: 100 }, owner), false);
    assert.equal(h.writes.length, 0);
});
