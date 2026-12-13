"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
function harness() {
    const ctx = vm.createContext({ console, Date, Blob }), data = new Map();
    ctx.window = ctx;
    for (const file of ["chronicle/changes", "chronicle/store", "chronicle/narrative-context", "chronicle/narrative-language", "chronicle/narrative-events",
        "chronicle/markdown", "chronicle/legacy-port", "adventures/persistence/atomic-documents"])
        vm.runInContext(fs.readFileSync(path.join(__dirname, "../modules", file + ".js"), "utf8"), ctx);
    const chronicle = ctx.AlekrythaeChronicleStore.create();
    let reject = "";
    const raw = { read: async (folder, key) => ({ ok: true, exists: data.has(folder + "/" + key), data: data.get(folder + "/" + key) }),
        write: async (folder, key, value) => {
            if (key === reject) return { ok: false, error: "synthetic failure" };
            data.set(folder + "/" + key, structuredClone(value)); return { ok: true };
        }, prepareBatch: chronicle.prepare };
    return { ctx, data, raw, chronicle, store: ctx.AlekrythaeDocumentStore.create(raw), fail: key => { reject = key; } };
}
const clock = { year: 24000, month: 1, day: 1, hour: 8, minute: 0, second: 0 };
test("rapid resource, task checkbox, inventory, journal, dialogue and containment changes retain every before/after in one adventure", async () => {
    const h = harness(), entity = { id: "same", name: "Ada", health: { current: 20, maximum: 20 }, tasks: [{ desc: "Kapı", done: false }],
        journal: [{ id: "j", title: "İz", lore: "Orman" }], envanter: [{ id: "i", name: "İksir", count: 2 }], containerKey: "root" };
    const save = () => h.store.write("A", "characters", { characters: [entity] }, { clock });
    await save();
    const actions = [];
    entity.health.current -= 7; actions.push(save()); entity.health.current += 3; actions.push(save());
    entity.tasks[0].done = true; actions.push(save()); entity.tasks[0].done = false; actions.push(save());
    entity.journal[0].lore = "Dağ"; actions.push(save()); entity.journal = []; actions.push(save());
    entity.envanter[0].count = 1; actions.push(save()); entity.envanter = []; actions.push(save());
    entity.containerKey = "location:taverna"; actions.push(save());
    await Promise.all(actions);
    await h.store.write("A", "story", { game: { time: clock }, messages: [{ id: "m", speakerName: "Ada", text: "İyi günler." }] }, { clock });
    await h.store.write("B", "characters", { characters: [{ id: "same", name: "DND kahramanı" }] }, { clock });
    const events = await h.chronicle.readAll(h.store, "A"), changes = events.flatMap(e => e.changes || []);
    const values = changes.filter(c => c.path.at(-1) === "current").map(c => [c.before, c.after]);
    assert.deepEqual(JSON.parse(JSON.stringify(values)), [[20, 13], [13, 16]]);
    assert.deepEqual(JSON.parse(JSON.stringify(changes.filter(c => c.path.at(-1) === "done").map(c => c.after))), [true, false]);
    assert(changes.filter(c => c.path.at(-1) === "done").every(c => c.path.at(-2) === "1"));
    assert(changes.some(c => c.action === "delete" && JSON.stringify(c.before).includes("Dağ")));
    const markdown = h.ctx.AlekrythaeChronicleMarkdown.render({ name: "A", events });
    assert.match(markdown, /İyi günler/); assert.match(markdown, /7 can kaybetti/); assert.match(markdown, /3 can kazandı/);
    assert.match(markdown, /içinden .* içine geçti/); assert(!markdown.includes("DND kahramanı"));
    assert(!/```|<details>|Önce:|Sonra:|location:taverna|Kayıt zamanı:/.test(markdown));
    assert.equal(new Set(events.map(event => event.sequence)).size, events.length);
});
test("paged history has no 240-event truncation and date bounds include both endpoints", async () => {
    const h = harness();
    for (let n = 0; n < 260; n++) await h.store.write("A", "characters", { characters: [{ id: "a", name: `Ada ${n}` }] },
        { clock: { ...clock, day: n < 120 ? 1 : 2 } });
    const events = await h.chronicle.readAll(h.store, "A");
    assert.equal(events.length, 260); assert(h.data.get("A/chronicle").pages >= 5);
    const md = h.ctx.AlekrythaeChronicleMarkdown;
    const selected = md.render({ name: "A", events, start: { ...clock, day: 2 }, end: { ...clock, day: 2 } });
    assert(!selected.includes("## 1. gün")); assert(selected.includes("## 2. gün")); assert(selected.includes("Ada 259"));
    assert.throws(() => md.render({ name: "A", events, start: { ...clock, day: 3 }, end: clock }));
});
test("a failed atomic journal commits neither game change nor history; a deferred projection recovers both", async () => {
    const h = harness();
    await h.store.write("A", "characters", { characters: [{ id: "a", name: "Başlangıç" }] }, { clock });
    const before = await h.chronicle.readAll(h.store, "A");
    h.fail(h.ctx.AlekrythaeDocumentStore.journalKey);
    await assert.rejects(h.store.write("A", "characters", { characters: [{ id: "a", name: "Kaybolmasın" }] }, { clock }));
    assert.equal((await h.chronicle.readAll(h.store, "A")).length, before.length);
    assert.equal((await h.store.read("A", "characters")).data.characters[0].name, "Başlangıç");
    h.fail("characters");
    await h.store.write("A", "characters", { characters: [{ id: "a", name: "Yeni" }] }, { clock });
    const recovered = h.ctx.AlekrythaeDocumentStore.create(h.raw);
    assert.equal((await recovered.read("A", "characters")).data.characters[0].name, "Yeni");
    assert.equal((await h.chronicle.readAll(recovered, "A")).length, before.length + 1);
});
test("the MD export rejects an adventure switch during its save and cannot read another game's events", async () => {
    const h = harness(); let current = true, read = false;
    const port = h.ctx.AlekrythaeChronicleLegacyPort.create({ units: {}, current: () => current,
        save: async () => { current = false; return true; }, events: () => { read = true; }, clock: () => clock });
    await assert.rejects(port.export({ owner: { folder: "A" } }), /Macera değişti/); assert.equal(read, false);
});
test("a legacy baseline is retained once, while UI clocks and metadata do not create phantom story events", async () => {
    const h = harness(); h.data.set("A/story", { game: { time: clock }, messages: [{ id: "old", text: "Eski konuşma", speakerName: "Meggy" }] });
    const story = structuredClone(h.data.get("A/story")); story.meta = { updatedAt: "today" }; story.calendar = { selectedDay: 3 };
    await h.store.write("A", "story", story, { clock });
    const events = await h.chronicle.readAll(h.store, "A");
    assert.equal(events.length, 2); assert.equal(events[0].kind, "legacy-dialogue"); assert.equal(events[1].kind, "baseline");
    assert.match(h.ctx.AlekrythaeChronicleMarkdown.render({ name: "A", events }), /Eski konuşma/);
});
