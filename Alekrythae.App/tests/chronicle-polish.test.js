"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
function api() {
    const context = vm.createContext({ setTimeout });
    for (const file of ["changes", "store", "narrative-context", "narrative-language", "narrative-events", "markdown"])
        vm.runInContext(fs.readFileSync(path.join(__dirname, "../modules/chronicle", file + ".js"), "utf8"), context);
    return { md: context.AlekrythaeChronicleMarkdown, store: context.AlekrythaeChronicleStore.create() };
}
const clock = { year: 24, month: 1, day: 1, hour: 0, minute: 0, second: 0 };
test("streamed prose matches normal output, yields to the UI, and cancels without a partial download", async () => {
    const { md } = api(), events = Array.from({ length: 130 }, (_, index) => ({ kind: "legacy-dialogue", sequence: index + 1, clock,
        message: { speakerName: "Ada", text: `Söz ${index}\r\nİkinci satır.` } }));
    let yields = 0, progress = 0;
    async function* source() { for (const event of events) yield event; }
    const parts = await md.renderParts({ name: "Öykü", events: source() }, { yieldWork: async () => yields++, progress: count => { progress = count; } });
    assert.equal(parts.join(""), md.render({ name: "Öykü", events }));
    assert.equal(progress, 130); assert.equal(yields, 4); assert(!parts.join("").includes("\r"));
    let alive = true;
    await assert.rejects(md.renderParts({ name: "A", events: source() }, { current: () => alive,
        yieldWork: async () => { alive = false; } }), /iptal/);
});
test("missing or reordered chronicle events are reported instead of silently producing a shortened story", async () => {
    for (const sequences of [[1, 3], [2, 1], [1]]) {
        const { store } = api();
        const read = async (_folder, key) => ({ ok: true, exists: true, data: key === "chronicle" ?
            { schemaVersion: 1, pages: 1, nextSequence: 4 } : { events: sequences.map(sequence => ({ sequence, clock })) } });
        await assert.rejects(store.readAll({ read }, "A"), /sırası|eksik/);
    }
});
test("ID-less duplicate dialogue, same-count inventory rename and combined quest edits all survive", () => {
    const { md } = api(), old = { speakerName: "Ada", text: "Aynı söz." };
    const path = ["characters", "characters", "Ada [person]"], task = { desc: "Kapıyı bul", done: false };
    const events = [{ kind: "changes", sequence: 1, clock, changes: [
        { path: ["story", "messages"], before: [old], after: [old, old], action: "edit" },
        { path: [...path, "envanter"], before: [{ id: "item", title: "Eski asa", qty: 1 }], after: [{ id: "item", title: "Gümüş asa", qty: 1 }] },
        { path: [...path, "quests", "Kayıp Anahtar [quest]", "tasks"], before: [task], after: [{ ...task, done: true }, { desc: "İçeri gir" }] },
        { path: [...path, "futureEngineSecret"], before: "önceki bilgi", after: "yeni bilgi" },
    ] }];
    const story = md.render({ name: "A", events });
    assert.equal((story.match(/Aynı söz/g) || []).length, 1);
    assert.match(story, /“Eski asa” eşyası artık “Gümüş asa”/);
    assert.match(story, /“Kapıyı bul” adımını tamamladı/); assert.match(story, /“İçeri gir”/);
    assert.match(story, /yeni bilgi/); assert(!story.includes("futureEngineSecret"));
});
test("a dialogue text edit retains its speaker and full new words", () => {
    const { md } = api();
    const events = [{ kind: "baseline", sequence: 1, clock, baseline: { story: { messages: [{ id: "speech", speakerName: "Meggy", text: "Eski söz." }] } } },
        { kind: "changes", sequence: 2, clock, changes: [{ path: ["story", "messages", "Meggy [speech]", "text"], before: "Eski söz.", after: "Yeni söz.", action: "edit" }] }];
    assert.match(md.render({ name: "A", events }), /Meggy, sözlerini yeniden kaleme aldı[\s\S]*Meggy söze girdi:[\s\S]*Yeni söz/);
});
