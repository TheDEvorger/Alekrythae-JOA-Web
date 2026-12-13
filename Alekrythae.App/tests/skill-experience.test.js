"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
require("../modules/character-sheet/skills/experience.js");
const experience = globalThis.AlekrythaeSkillExperience;

test("old string experience adds numerically and metadata cannot break the skill tab", () => {
    const tree = {
        fiziksel: [{ exp: "120000" }, { exp: "60000" }],
        arcana: [{ isFamily: true, exp: 0, spells: [{ exp: "40000" }, null, { exp: "60000" }] }],
        metadata: { note: "keep me" },
    };
    assert.equal(experience.normalize(tree, {}).fiziksel[0].exp, 120000);
    tree.fiziksel[0].exp += 100;
    assert.equal(tree.fiziksel[0].exp, 120100);
    assert.equal(experience.total(tree), 180100);
    assert.equal(
        tree.arcana[0].spells.reduce((sum, spell) => sum + spell.exp, 0),
        100000,
    );
    assert.deepEqual(tree.metadata, { note: "keep me" });
});

test("malformed categories and non-finite experience cannot create negative or NaN bars", () => {
    const tree = experience.normalize(
        {
            fiziksel: [null, { exp: -10 }, { exp: "Infinity" }, { exp: "oops" }],
            arcana: [{ isFamily: true, spells: "broken" }],
            dogustan: "broken",
        },
        {},
    );
    assert.equal(tree.fiziksel.length, 3);
    assert.deepEqual(
        tree.fiziksel.map((skill) => skill.exp),
        [0, 0, 0],
    );
    assert.deepEqual(tree.arcana[0].spells, []);
    assert.deepEqual(tree.dogustan, []);
    assert.equal(experience.total(tree), 0);
    assert.equal(
        experience.total({ fiziksel: [{ exp: Number.MAX_VALUE }, { exp: Number.MAX_VALUE }] }),
        Number.MAX_VALUE,
    );
});
