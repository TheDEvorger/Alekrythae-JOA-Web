"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const { fixture } = require("./helpers/sheet-session");
function harness() {
    const h = fixture();
    for (const key of ["ALEK_SECONDS_PER_MINUTE", "ALEK_MINUTES_PER_HOUR", "ALEK_HOURS_PER_DAY", "ALEK_DAYS_PER_MONTH",
        "ALEK_MONTHS_PER_YEAR", "ALEK_DAYS_PER_YEAR", "ALEK_SECONDS_PER_HOUR", "ALEK_SECONDS_PER_DAY", "advanceGameTimeFields"]) h.init(key);
    for (const file of ["markdown", "dialogs", "legacy-port"])
        vm.runInContext(fs.readFileSync(path.join(__dirname, "../modules/chronicle", file + ".js"), "utf8"), h.ctx);
    return h;
}
test("story-clock units use the saved lore calendar and roll all boundaries without touching resources", async () => {
    const h = harness();
    // Lore revision (21 Nov 2026): a year has 6 months of 24 days.
    const start = { year: 23999, month: 6, day: 24, hour: 35, minute: 239, second: 23 };
    let actual = structuredClone(start), saved = 0;
    const resource = { health: 12, mana: 34, stamina: 56, metanet: 78 }, before = structuredClone(resource);
    const units = { minutes: 24, hours: 24 * 240, days: 24 * 240 * 36, months: 24 * 240 * 36 * 24, years: 24 * 240 * 36 * 24 * 6 };
    const port = h.ctx.AlekrythaeChronicleLegacyPort.create({ units, current: () => true, clock: () => structuredClone(actual),
        shift: (clock, seconds) => h.ctx.advanceGameTimeFields(clock, "alekrytha", seconds),
        advanceSeconds: delta => { h.ctx.advanceGameTimeFields(actual, "alekrytha", delta); }, save: async () => { saved++; return true; }, refresh() {} });
    for (const [key, amount] of Object.entries(units)) assert.equal(port.seconds({ [key]: 1 }), amount);
    assert.equal(port.preview({ minutes: 1 }).year, 24000);
    assert.equal(port.preview({ minutes: 1 }).month, 1);
    await port.advance({ minutes: 1 }, {});
    assert.deepEqual(actual, { year: 24000, month: 1, day: 1, hour: 0, minute: 0, second: 23 });
    assert.deepEqual(resource, before); assert.equal(saved, 1);
    assert.equal(h.ctx.ALEK_MONTHS_PER_YEAR, 6);
    const shifted = (clock, seconds) => JSON.parse(JSON.stringify(h.ctx.advanceGameTimeFields({ hour: 0, minute: 0, second: 0, ...clock }, "alekrytha", seconds)));
    assert.deepEqual(shifted({ year: 1, month: 6, day: 5 }, units.months), { year: 2, month: 1, day: 5, hour: 0, minute: 0, second: 0 }, "the 6th month rolls into the next year");
    assert.deepEqual(shifted({ year: 1, month: 3, day: 5 }, units.years), { year: 2, month: 3, day: 5, hour: 0, minute: 0, second: 0 }, "one year is 6 × 24 days");
    for (const value of [-1, .5, 1000000, Infinity]) assert.throws(() => port.seconds({ minutes: value }));
    await assert.rejects(port.advance({}, {}), /en az bir süre/);
});
test("MD range choices independently support all-time or explicit dates and reject reversed/invalid boundaries", async () => {
    const h = harness(); let modal, exported = null;
    const owner = { folder: "A" }, clock = { year: 24000, month: 2, day: 3, hour: 4, minute: 5, second: 6 };
    h.ctx.AlekrythaeChronicleDialogs.openRange({ capture: () => owner, current: value => value === owner,
        info: () => ({ name: "DND" }), clock: () => clock, modal: value => { modal = value; }, export: async range => { exported = range; } });
    const selects = modal.body.querySelectorAll("select"), fields = modal.body.querySelectorAll(".basic-date-fields");
    assert.equal(await modal.onSave(), true); assert.equal(exported.start, null); assert.equal(exported.end, null);
    for (const select of selects) Object.defineProperty(select, "value", { configurable: true, value: "date", writable: true });
    assert.equal(await modal.onSave(), true); assert.equal(exported.start.minute, 5); assert.equal(exported.end.minute, 239);
    fields[0].querySelector('[data-date-field="year"]').value = "24001";
    assert.equal(await modal.onSave(), false); assert.match(modal.body.textContent, /sonra olamaz/);
    fields[0].querySelector('[data-date-field="year"]').value = "24000";
    fields[0].querySelector('[data-date-field="month"]').value = "7";
    assert.equal(await modal.onSave(), false); assert.match(modal.body.textContent, /geçerli bir tam sayı/);
    assert.equal(exported.owner, owner);
});
