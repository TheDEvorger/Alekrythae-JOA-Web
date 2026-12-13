"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const { ABSENT, merge3 } = require("../sync/merge");

test("independent field edits on the same record are both kept", () => {
    const base = { characters: [{ id: "a", hp: 10, mana: 5 }] };
    const ours = { characters: [{ id: "a", hp: 7, mana: 5 }] };
    const theirs = { characters: [{ id: "a", hp: 10, mana: 2 }] };
    assert.deepEqual(merge3(base, ours, theirs), { characters: [{ id: "a", hp: 7, mana: 2 }] });
});

test("concurrent Tavern messages from two players are both appended", () => {
    const base = { messages: [{ id: "m1", text: "Selam" }] };
    const ours = { messages: [...base.messages, { id: "m2", text: "Anlatıcı" }] };
    const theirs = { messages: [...base.messages, { id: "m3", text: "Oyuncu" }] };
    assert.deepEqual(merge3(base, ours, theirs).messages.map((m) => m.id), ["m1", "m3", "m2"]);
});

test("a delete is applied only when the other side left the record untouched", () => {
    const base = { list: [{ id: "a", v: 1 }, { id: "b", v: 1 }] };
    const ours = { list: [{ id: "a", v: 1 }, { id: "b", v: 2 }] };
    const theirs = { list: [] };
    assert.deepEqual(merge3(base, ours, theirs), { list: [{ id: "b", v: 2 }] });
});

test("same field changed on both sides: incoming wins, blind writes keep the stored value", () => {
    assert.deepEqual(merge3({ x: 1 }, { x: 2 }, { x: 3 }), { x: 3 });
    assert.deepEqual(merge3(ABSENT, { x: 2, y: 1 }, { x: 3, z: 1 }, { preferOurs: true }), { x: 2, z: 1, y: 1 });
});

test("an unchanged stale writer never reverts somebody else's change", () => {
    const base = { day: { speakerIds: ["a"] }, time: 1 };
    const ours = { day: { speakerIds: ["a", "b"] }, time: 5 };
    assert.deepEqual(merge3(base, ours, structuredClone(base)), ours);
});

test("string id lists merge as sets and reorders are kept", () => {
    assert.deepEqual(merge3(["a", "b"], ["a", "b", "c"], ["b"]), ["b", "c"]);
    const base = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const reordered = [{ id: 3 }, { id: 1 }, { id: 2 }];
    assert.deepEqual(merge3(base, reordered, [...base, { id: 4 }]).map((x) => x.id), [3, 1, 2, 4]);
});
