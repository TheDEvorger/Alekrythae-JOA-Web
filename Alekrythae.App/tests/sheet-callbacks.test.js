"use strict";
const assert = require("node:assert/strict"),
    test = require("node:test");
const { fixture } = require("./helpers/sheet-session");
const { deferred } = require("./helpers/adventure-session");

function origin() {
    const h = fixture(),
        char = {},
        cards = [],
        callbacks = {},
        add = {};
    const species = { addEventListener: (_type, run) => (callbacks.change = run) };
    const container = { querySelector: (id) => ({ "#i_species_card": species, "#r21AddPeopleBtn": add })[id] };
    Object.assign(h.ctx, {
        R21_ADD_CUSTOM_SPECIES: "custom",
        r23LoreInputModal: async () => "New",
        normalizeGenericEntityCards: () => cards,
        genericEntityCards: () => cards,
        genericEntityDefinition: () => ({ title: "Origin" }),
        normalizeGenericEntity: (item) => item,
    });
    h.init("r21CreateOriginRegistryCard");
    h.init("wireR21OriginControls");
    h.ctx.wireR21OriginControls(container, char, false, () => h.rendered.push("origin"));
    const start = (type) => (type === "people" ? add.onclick() : callbacks.change({ target: { value: "custom" } }));
    return { ...h, char, cards, start };
}

test("origin creation rejects late prompt and registry save before touching a new visit or linking its character", async () => {
    for (const type of ["people", "species"]) {
        for (const stage of ["prompt", "registry", "link"]) {
            const h = origin(),
                entered = deferred(),
                gate = deferred();
            let writes = 0;
            if (stage === "prompt")
                h.ctx.r23LoreInputModal = () => {
                    entered.resolve();
                    return gate.promise;
                };
            else
                h.ctx.saveToDB = async () => {
                    writes++;
                    if (writes === (stage === "registry" ? 1 : 2)) {
                        entered.resolve();
                        return gate.promise;
                    }
                    return true;
                };
            const pending = h.start(type);
            await entered.promise;
            h.switchTo("B");
            h.switchTo("A");
            gate.resolve(stage === "prompt" ? "Old" : true);
            await pending;
            assert.equal(h.rendered.length, 0);
            assert.equal(writes, stage === "prompt" ? 0 : stage === "registry" ? 1 : 2);
            if (stage !== "link") assert.deepEqual(h.char, {});
        }
    }
});

test("origin callbacks honor failed saves and still link a current custom species or people", async () => {
    for (const type of ["people", "species"]) {
        const failed = origin();
        failed.ctx.saveToDB = async () => false;
        await failed.start(type);
        assert.deepEqual(failed.char, {});
        const h = origin();
        await h.start(type);
        assert.equal(h.char[type === "people" ? "peopleCardId" : "speciesCardId"], h.cards[0].id);
        assert.equal(h.saved.length, 2);
        assert.equal(h.rendered.length, 1);
    }
});

test("lore folder async save does not redraw after replacement or failure", async () => {
    for (const stale of [false, true]) {
        const h = fixture(),
            gate = deferred(),
            folder = { id: "same", name: "Folder" };
        let modal;
        h.ctx.showV2Modal = (options) => {
            modal = options;
            return {};
        };
        h.ctx.saveToDB = () => gate.promise;
        h.init("openLoreFolderEditor");
        h.ctx.openLoreFolderEditor(folder);
        const pending = modal.onSave();
        if (stale) {
            h.switchTo("B");
            h.switchTo("A");
        }
        gate.resolve(stale);
        assert.equal(await pending, false);
        assert.equal(h.rendered.length, 0);
    }
});

test("lore writes reject an old owner, and a late current write returns false after transition", async () => {
    const h = fixture(),
        owner = h.ctx.joaSession.capture(),
        record = { entry: {}, editableTitle: true };
    h.init("saveLoreRecord");
    h.switchTo("B");
    h.switchTo("A");
    assert.equal(await h.ctx.saveLoreRecord(record, { title: "Old" }, owner), false);
    assert.deepEqual(record.entry, {});
    assert.equal(h.saved.length, 0);
    const gate = deferred();
    h.ctx.saveToDB = () => gate.promise;
    const pending = h.ctx.saveLoreRecord(record, { title: "Current", body: "Text" });
    h.switchTo("B");
    gate.resolve(true);
    assert.equal(await pending, false);
    assert.equal(record.entry.title, "Current");
});

function reverie() {
    const h = fixture(),
        entry = { id: "same", title: "Story", sealed: false };
    Object.assign(h.ctx, {
        reverieUnlockedIds: new Set(),
        reverieData: { entries: [entry] },
        activeReverieId: "same",
        normalizeGameRuntime: () => ({ mode: "real_world" }),
        calendarMonthsForGameMode: () => ["Month"],
        normalizeReverieYearValue: String,
        calendarDaysInMonthForMode: () => 30,
        clamp: (n, min, max) => Math.min(max, Math.max(min, n)),
        makeReverieVisual() {},
        renderReverieStoryBlocks() {},
        normalizeReverieStoryBlocks: () => [],
        __reverieResizeHandler: null,
        collectReverieStoryBlocks: () => [],
        reveriePlainTextFromBlocks: () => "Text",
    });
    h.init("renderReverieSheet");
    h.ctx.renderReverieSheet(entry);
    return { ...h, entry };
}

test("Reverie sealing stops before its second write when the first save fails or belongs to an old visit", async () => {
    for (const stale of [false, true]) {
        const h = reverie(),
            gate = deferred();
        let writes = 0;
        h.ctx.saveToDB = () => {
            writes++;
            return gate.promise;
        };
        const pending = h.document.querySelector("button.seal").onclick();
        if (stale) {
            h.switchTo("B");
            h.switchTo("A");
            h.ctx.reverieUnlockedIds.add("same");
        }
        gate.resolve(stale);
        assert.equal(await pending, false);
        assert.equal(h.entry.sealed, false);
        assert.equal(writes, 1);
        if (stale) assert.equal(h.ctx.reverieUnlockedIds.has("same"), true);
    }
});

test("current Reverie sealing completes both saves and redraws the sealed story", async () => {
    const h = reverie();
    await h.document.querySelector("button.seal").onclick();
    assert.equal(h.entry.sealed, true);
    assert.equal(h.saved.length, 2);
    assert(h.document.querySelector(".reverie-sheet.is-readonly"));
});

test("closing the emoji panel never touches or saves the shared adventure", async () => {
    const h = fixture(),
        panel = h.document.createElement("div");
    h.document.body.appendChild(panel);
    h.ctx.emojiKeyboardPanel = panel;
    h.ctx.storyData = { settings: {} };
    let scheduled = 0;
    h.ctx.scheduleAutoSave = () => scheduled++;
    h.init("closeEmojiKeyboard");
    await h.ctx.closeEmojiKeyboard();
    assert.equal(panel.isConnected, false);
    assert.equal(h.ctx.emojiKeyboardPanel, null);
    assert.equal(scheduled, 0);
    h.ctx.storyData.settings.emojiKeyboard = { open: true };
    await h.ctx.closeEmojiKeyboard();
    assert.deepEqual(h.ctx.storyData.settings.emojiKeyboard, { open: true });
    assert.equal(scheduled, 0);
});

test("late skill and journal redraws cannot replace another tab or another adventure", () => {
    for (const name of ["drawUI", "redraw"]) {
        const h = fixture(), owner = h.ctx.joaSession.capture(), visit = {};
        const container = { isConnected: true, __alekSheetViewVisit: {} };
        Object.assign(h.ctx, { eventOwner: owner, viewVisit: visit, container });
        h.init(name);
        assert.doesNotThrow(() => h.ctx[name]());
        container.__alekSheetViewVisit = visit;
        h.switchTo("B");
        assert.doesNotThrow(() => h.ctx[name]());
    }
});
