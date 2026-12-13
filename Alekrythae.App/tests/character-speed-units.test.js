"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const { fixture } = require("./helpers/sheet-session");

function harness() {
    const h = fixture(), host = h.document.querySelector("main");
    for (const name of ["journey/fields", "live-draft"])
        vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../modules/character-sheet", name + ".js"), "utf8"), h.ctx);
    Object.assign(h.ctx, {
        normalizeCharacterStats: value => value || {}, statAverageOf: () => 0,
        detailPanel: host, normalizeGender: value => value || "Erkek", genderLoreSigilMarkup: () => "",
        livingOriginSelectOptions: () => "", optionalLifeAge: value => Number(value),
        getGenericEntityById: () => null, JOA_DEFAULT_TRAVEL_SPEED_MPS: 1.4,
    });
    for (const name of ["r21EnsureSheetModules", "characterStatsEditorMarkup", "readCharacterClassAndStats",
        "renderCharacterSheetRecovery"]) h.init(name);
    const character = { id: "one", name: "One", travelSpeed: 2, jumpStrength: 5, stats: {},
        healthRecoveryPerHour: 1, manaRecoveryPerHour: 2, staminaRecoveryPerHour: 3, metanetRecoveryPerHour: 4 };
    return { ...h, host, character };
}
const near = (actual, expected) => assert(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);

test("manual resources hide automatic recovery settings and preserve old saved rates on both sheets", () => {
    for (const fallback of [false, true]) {
        const h = harness();
        const rates = ["healthRecoveryPerHour", "manaRecoveryPerHour", "staminaRecoveryPerHour", "metanetRecoveryPerHour"];
        const before = rates.map(key => h.character[key]);
        if (fallback) h.ctx.renderCharacterSheetRecovery(h.character, h.host);
        else h.host.innerHTML = h.ctx.characterStatsEditorMarkup(h.character, false, "");
        for (const key of rates) assert.equal(h.host.querySelector(`[data-field="${key}"]`), null);
        assert.equal(h.host.querySelector("#i_stamina_recovery,#i_metanet_recovery,#i_health_recovery,#i_mana_recovery"), null);
        if (fallback) h.host.__collectCharacterSheetDraft();
        else h.ctx.readCharacterClassAndStats(h.character, h.host);
        assert.deepEqual(rates.map(key => h.character[key]), before);
    }
});

test("BASIC sheets omit movement and jumping, retaining legacy saved values",()=>{
    for(const fallback of [false,true]){
        const h=harness();h.character.travelSpeed=1.2345;h.character.jumpStrength=.12345;
        if(fallback)h.ctx.renderCharacterSheetRecovery(h.character,h.host);
        else h.host.innerHTML=h.ctx.characterStatsEditorMarkup(h.character,false,"");
        assert.equal(h.host.querySelector("#i_travel_speed,#i_jump_strength,[data-field='travelSpeed'],[data-field='jumpStrength']"),null);
        assert(!h.host.textContent.includes("Hareket Özellikleri"));
        if(fallback)h.host.__collectCharacterSheetDraft();else h.ctx.readCharacterClassAndStats(h.character,h.host);
        near(h.character.travelSpeed,1.2345);near(h.character.jumpStrength,.12345);
    }
});

test("blank or invalid visible values leave saved speeds intact and bridge apply still accepts m/s", () => {
    const h = harness(), fields = h.ctx.AlekrythaeJourneyFields;
    for (const value of ["", "-", "not a number"])
        assert.equal(fields.readTarget(h.character, { id: "i_travel_speed", value, dataset: { speedUnit: "kmh" } }).changed, false);
    near(h.character.travelSpeed, 2);
    fields.apply(h.character, "travelSpeed", 80);
    fields.apply(h.character, "jumpStrength", 7);
    near(h.character.travelSpeed, 80); near(h.character.jumpStrength, 7);
});
