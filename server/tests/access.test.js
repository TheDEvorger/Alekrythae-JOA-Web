"use strict";
// Record-level permissions: players own their characters, the master owns everything else.
const assert = require("node:assert/strict");
const test = require("node:test");
const { applyAccess } = require("../sync/access/policy");
const { absoluteSeconds } = require("../sync/access/tavern");
const { undoesVisible } = require("../sync/access/refusal");

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const time = (second) => ({ year: 1, month: 1, day: 1, hour: 0, minute: 0, second });
function stored() {
    return {
        characters: { meta: { schemaVersion: 21 }, characters: [
            { id: "pc", name: "Deniz'in kahramanı", hp: 10, containerKey: "root" },
            { id: "npc", name: "Muhafız", containerKey: "location:l1" },
            { id: "gm", name: "Anlatıcının kahramanı", containerKey: "root" },
        ] },
        locations: { meta: {}, locations: [{ id: "l1", name: "Han", containerKey: "root" }] },
        story: {
            meta: {}, calendar: { currentYear: 1, currentMonth: 1, selectedDay: 1, view: "stage" }, messages: [], days: { "1-1-1": { speakerIds: ["npc"], notes: [] } },
            game: { mode: "alekrytha", time: time(0), timeLedger: [], entityCards: [
                { id: "sword", entityType: "item", name: "Kılıç", containerKey: "character:pc" },
                { id: "gem", entityType: "item", name: "Taş", containerKey: "item:sword" },
                { id: "chest", entityType: "item", name: "Sandık", containerKey: "location:l1" },
            ] },
        },
        forgotten: { meta: {}, entries: [] },
    };
}
const OWNERS = { pc: "p1", gm: "m" };

function write(who, change, owners = OWNERS) {
    const db = stored();
    const next = clone(db);
    change(next);
    const keys = Object.keys(next).filter((key) => JSON.stringify(next[key]) !== JSON.stringify(db[key]));
    const result = applyAccess({
        access: { role: who === "m" ? "master" : "player", playerId: who }, owners,
        documents: keys.map((key) => ({ key, data: next[key] })), read: (key) => clone(db[key]),
    });
    const out = { ...db };
    for (const doc of result.documents) out[doc.key] = doc.data;
    return { ...out, claimed: result.claimed };
}
const character = (docs, id) => docs.characters.characters.find((item) => item.id === id);
const card = (docs, id) => docs.story.game.entityCards.find((item) => item.id === id);

test("master: may move a player's character and give it items, never change or take them", () => {
    const docs = write("m", (d) => {
        Object.assign(character(d, "pc"), { hp: 1, containerKey: "location:l1" });
        card(d, "sword").name = "Kırık kılıç";
        card(d, "gem").containerKey = "location:l1";
        card(d, "chest").containerKey = "character:pc";
        d.story.game.entityCards.push({ id: "potion", entityType: "item", containerKey: "character:pc" });
        character(d, "npc").name = "Yüzbaşı";
        character(d, "gm").hp = 3;
    });
    assert.deepEqual([character(docs, "pc").hp, character(docs, "pc").containerKey], [10, "location:l1"]);
    assert.equal(card(docs, "sword").name, "Kılıç");
    assert.equal(card(docs, "gem").containerKey, "item:sword");
    assert.equal(card(docs, "chest").containerKey, "character:pc");
    assert.ok(card(docs, "potion"));
    assert.equal(character(docs, "npc").name, "Yüzbaşı");
    assert.equal(character(docs, "gm").hp, 3);
});

test("master: deleting or archiving a player's character or items is refused; NPCs may go", () => {
    const docs = write("m", (d) => {
        d.characters.characters = d.characters.characters.filter((item) => !["pc", "npc"].includes(item.id));
        d.story.game.entityCards = d.story.game.entityCards.filter((item) => item.id !== "sword");
        d.forgotten.entries.push({ id: "f1", key: "item:sword", type: "item", snapshot: {} }, { id: "f2", key: "character:npc", type: "character", snapshot: {} });
    });
    assert.ok(character(docs, "pc"));
    assert.equal(character(docs, "npc"), undefined);
    assert.ok(card(docs, "sword"));
    assert.deepEqual(docs.forgotten.entries.map((entry) => entry.id), ["f2"]);
});

test("player: own character and what it carries are theirs; the rest keeps its stored value", () => {
    const docs = write("p1", (d) => {
        character(d, "pc").hp = 4;
        character(d, "npc").name = "Hain";
        d.locations.locations[0].name = "Yanık Han";
        card(d, "sword").name = "Parlak kılıç";
        card(d, "gem").containerKey = "character:pc";
        card(d, "chest").name = "Benim sandığım";
        d.story.game.entityCards.push({ id: "rope", entityType: "item", containerKey: "item:sword" }, { id: "loot", entityType: "item", containerKey: "root" });
        d.characters.characters.push({ id: "second", containerKey: "root" });
        d.story.calendar.view = "month";
    });
    assert.equal(character(docs, "pc").hp, 4);
    assert.equal(character(docs, "npc").name, "Muhafız");
    assert.equal(docs.locations.locations[0].name, "Han");
    assert.equal(card(docs, "sword").name, "Parlak kılıç");
    assert.equal(card(docs, "gem").containerKey, "character:pc");
    assert.equal(card(docs, "chest").name, "Sandık");
    assert.ok(card(docs, "rope"));
    assert.equal(card(docs, "loot"), undefined);
    assert.equal(character(docs, "second"), undefined);
    assert.equal(docs.story.calendar.view, "stage");
    assert.equal(docs.claimed, null);
});

test("player: cannot carry their items out, delete their character, or archive others' cards", () => {
    const docs = write("p1", (d) => {
        card(d, "sword").containerKey = "location:l1";
        d.characters.characters = d.characters.characters.filter((item) => item.id !== "pc");
        d.story.game.entityCards = d.story.game.entityCards.filter((item) => !["gem", "chest"].includes(item.id));
        d.forgotten.entries.push({ id: "f1", key: "item:gem", type: "item", snapshot: {} }, { id: "f2", key: "item:chest", type: "item", snapshot: {} });
    });
    assert.equal(card(docs, "sword").containerKey, "character:pc");
    assert.ok(character(docs, "pc"));
    assert.equal(card(docs, "gem"), undefined);
    assert.ok(card(docs, "chest"));
    assert.deepEqual(docs.forgotten.entries.map((entry) => entry.id), ["f1"]);
});

test("player without a character: the first one they create becomes theirs", () => {
    const docs = write("p2", (d) => {
        d.characters.characters.push({ id: "new", name: "Yeni", containerKey: "root" }, { id: "extra", containerKey: "root" });
        d.story.game.entityCards.push({ id: "cloak", entityType: "item", containerKey: "character:new" });
    });
    assert.equal(docs.claimed, "new");
    assert.ok(character(docs, "new"));
    assert.equal(character(docs, "extra"), undefined);
    assert.ok(card(docs, "cloak"));
});

test("player in the Tavern: own lines, own stage presence and the clock moved by those lines", () => {
    const line = (id, speakerId, durationSeconds = 30) => ({ id, speakerType: "character", speakerId, text: "…", durationSeconds });
    const docs = write("p1", (d) => {
        d.story.messages.push(line("m1", "pc"), line("m2", "npc"), { id: "m3", speakerType: "meggy", speakerId: "meggy" });
        d.story.days["1-1-1"].speakerIds = ["pc"];
        d.story.days["1-1-2"] = { speakerIds: ["pc", "npc"], notes: ["gizli"] };
        d.story.game.time = time(30);
        d.story.game.timeLedger.push({ id: "t1", seconds: 30 });
    });
    assert.deepEqual(docs.story.messages.map((message) => message.id), ["m1"]);
    assert.deepEqual(docs.story.days["1-1-1"].speakerIds, ["npc", "pc"]);
    assert.deepEqual(docs.story.days["1-1-2"], { speakerIds: ["pc"], notes: [], locationId: null, ambiance: null, bard: null });
    assert.equal(docs.story.game.time.second, 30);
    assert.deepEqual(docs.story.game.timeLedger.map((entry) => entry.id), ["t1"]);
    const jumped = write("p1", (d) => {
        d.story.messages.push(line("m4", "pc", 10));
        d.story.game.time = { ...time(0), hour: 5 };
    });
    assert.deepEqual(jumped.story.messages.map((message) => message.id), ["m4"]);
    assert.equal(jumped.story.game.time.hour, 0);
    const silent = write("p1", (d) => (d.story.game.time = time(20)));
    assert.equal(silent.story.game.time.second, 0);
});

test("lore clock arithmetic matches the application's calendar", () => {
    const day = 24 * 240 * 36;
    assert.equal(absoluteSeconds({ year: 0, month: 1, day: 2, hour: 0, minute: 0, second: 0 }, "alekrytha"), day);
    assert.equal(absoluteSeconds({ year: 1, month: 1, day: 1, hour: 0, minute: 1, second: 0 }, "alekrytha"), 144 * day + 24);
    assert.equal(absoluteSeconds({ year: 1, month: 2, day: 1, hour: 1, minute: 0, second: 0 }, "other_realm"), 30 * 86400 + 3600);
});

test("refusal notice: only a stored value that comes back counts, not dropped defaults or seeds", () => {
    assert.equal(undoesVisible({ id: "npc", name: "Muhafız" }, { id: "npc", name: "Muhafız", sheetModules: { stats: true } }), false);
    assert.equal(undoesVisible({ days: {} }, { days: { "1-1-1": { speakerIds: [], notes: [] } } }), false);
    assert.equal(undoesVisible({ groups: [] }, { groups: [{ id: "g", name: "24 Irk" }] }), false);
    assert.equal(undoesVisible({ speakerIds: ["npc"] }, { speakerIds: ["npc", "pc"] }), false);
    assert.equal(undoesVisible({ storyRole: "Rehber" }, { storyRole: "Hain" }), true);
    assert.equal(undoesVisible({ speakerIds: ["npc"] }, { speakerIds: [] }), true);
    assert.equal(undoesVisible({ list: [{ id: "x", hp: 1 }] }, { list: [] }), true);
    assert.equal(undoesVisible({ list: [{ id: "x", hp: 1 }] }, { list: [{ id: "x", hp: 2 }] }), true);
    assert.equal(undoesVisible({ note: "eski" }, {}), true);
});
