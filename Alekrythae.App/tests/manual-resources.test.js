"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { legacyHarness, clone } = require("./helpers/adventure-session");

test("elapsed story time never spends or recovers any pool or legacy fractional carry", () => {
    const h = legacyHarness(), game = h.game();
    Object.assign(game, { mode: "alekrytha", time: { second: 0 }, timeLedger: [] });
    const characters = [{ id: "one", health: { current: 20, maximum: 100 }, arcanaReserve: { current: 40, maximum: 240 },
        stamina: { current: 30, maximum: 100 }, metanet: { current: 60, maximum: 100 },
        healthRecoveryPerHour: 100, manaRecoveryPerHour: 100, staminaRecoveryPerHour: 100, metanetRecoveryPerHour: 100,
        recoveryCarry: { health: .9, mana: .8, stamina: .7, metanet: .6 }, metanetDrainCarry: .99, travelStaminaCarryM: 239 }];
    const before = clone(characters);
    Object.assign(h.ctx, {
        getAllCharacters: () => { throw Error("A story clock must not process character resources"); },
        applyHourlyRecovery: () => { throw Error("Automatic recovery must not run"); },
        applyFixedMetanetDrain: () => { throw Error("Automatic fatigue must not run"); },
        advanceGameTimeFields: (time, _mode, seconds) => { time.second += seconds; },
        syncCalendarFromGameTime() {}, updateAdventureNavButton() {}, formatGameTime: () => "story time", makeId: () => "test-clock",
        syncRealWorldTime: value => { value.time.second++; },
    });
    h.init("advanceGameSeconds");
    const result = h.ctx.advanceGameSeconds(86400, { persist: false, healthRecoveryMultiplier: 100, manaRecoveryMultiplier: 100,
        staminaRecoveryMultiplier: 100, metanetRecoveryMultiplier: 100, resourceCharacterIds: ["one"] });
    assert.equal(game.time.second, 86400);
    assert.equal(result.recovery.health + result.recovery.mana + result.recovery.stamina + result.recovery.metanet, 0);
    assert.equal(result.metanetDrain.metanet, 0);
    assert.equal(result.travel, null);
    assert.equal(game.timeLedger.length, 1);
    assert.deepEqual(characters, before);
    game.mode = "real_world";
    h.ctx.advanceGameSeconds(86400, { persist: false });
    assert.deepEqual(characters, before);
    assert.equal(game.time.second, 86401);
});

test("retired travel adapters cannot silently spend manual Takat", () => {
    const h = legacyHarness(), character = { id: "one", stamina: { current: 72, maximum: 100 }, travelStaminaCarryM: 239 };
    const before = clone(character);
    h.init("joaSpendTravelStamina");
    assert.equal(h.ctx.joaSpendTravelStamina([character], 1000000).length, 0);
    assert.deepEqual(character, before);
});
