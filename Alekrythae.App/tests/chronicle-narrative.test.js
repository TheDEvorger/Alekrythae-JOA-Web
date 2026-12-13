"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
function renderer() {
    const ctx = vm.createContext({});
    for (const name of ["narrative-context", "narrative-language", "narrative-events", "markdown"])
        vm.runInContext(fs.readFileSync(path.join(__dirname, "../modules/chronicle", name + ".js"), "utf8"), ctx);
    return ctx.AlekrythaeChronicleMarkdown;
}
const clock = { year: 24000, month: 1, day: 2, hour: 8, minute: 0, second: 0 };
const baseline = { kind: "baseline", sequence: 1, clock: { ...clock, day: 1 }, baseline: {
    characters: { characters: [{ id: "secret-char", name: "Ada", surname: "Demir", title: "Gezgin", health: { current: 20, maximum: 20 },
        envanter: [{ id: "secret-item", title: "İksir", qty: 2, description: "Gümüş şişede, acı kokulu." }],
        quests: [{ id: "secret-quest", title: "Kayıp Anahtar", lore: "Han kapısını aç.", tasks: [{ desc: "Kapıyı bul", done: false }] }],
        journal: [{ id: "secret-note", title: "Ormandaki İz", lore: "İzler kuzeye gidiyor." }], containerKey: "root" }] },
    locations: { locations: [{ id: "secret-place", name: "Gümüş Han" }] },
} };
const change = (tail, before, after, action = "edit") => ({ path: ["characters", "characters", "Gezgin [secret-char]", ...tail], before, after, action });
test("MD reads as a named story, keeps full dialogue and actions, and exports no technical ledger", () => {
    const events = [baseline,
        { kind: "changes", sequence: 2, clock, changes: [change(["health", "current"], 20, 13)] },
        { kind: "changes", sequence: 3, clock, changes: [change(["health", "current"], 13, 16)] },
        { kind: "changes", sequence: 4, clock, changes: [change(["quests", "Kayıp Anahtar [secret-quest]", "tasks", "1", "done"], false, true)] },
        { kind: "changes", sequence: 5, clock, changes: [change(["quests", "Kayıp Anahtar [secret-quest]", "tasks", "1", "done"], true, false)] },
        { kind: "changes", sequence: 6, clock, changes: [change(["journal", "Ormandaki İz [secret-note]", "lore"], "İzler kuzeye gidiyor.", "İzler güneye dönmüş.")] },
        { kind: "changes", sequence: 7, clock, changes: [change(["envanter", "İksir [secret-item]", "qty"], 2, 1)] },
        { kind: "changes", sequence: 8, clock, changes: [change(["containerKey"], "root", "location:secret-place")] },
        { kind: "changes", sequence: 9, clock, changes: [{ path: ["story", "messages", "Meggy [secret-message]"], before: null,
            after: { id: "secret-message", speakerName: "Meggy", text: "İzleri takip et.\nKapıyı bulunca haber ver.", mvVoiceId: 232 }, action: "add" }] },
    ];
    const md = renderer().render({ name: "Han Yolculuğu", events, start: clock });
    assert.match(md, /Ada Demir, 7 can kaybetti/); assert.match(md, /Ada Demir, 3 can kazandı/);
    assert.match(md, /“Kayıp Anahtar” yolundaki “Kapıyı bul” adımını tamamladı/);
    assert.match(md, /“Kapıyı bul” adımını yeniden tamamlanması gerekenler arasına aldı/);
    assert.match(md, /İzler kuzeye gidiyor/); assert.match(md, /İzler güneye dönmüş/);
    assert.match(md, /1 adet “İksir”/); assert.match(md, /Gümüş şişede, acı kokulu/); assert.match(md, /“Gümüş Han” içine geçti/);
    assert.match(md, /Meggy söze girdi:\n\n> İzleri takip et\.\n> Kapıyı bulunca haber ver\./);
    assert(!/secret-|```|<details>|Önce:|Sonra:|Kayıt zamanı|mvVoiceId|containerKey|→|\bcurrent\b|\bmaximum\b/.test(md));
    assert.equal((md.match(/^## /gm) || []).length, 1);
});
test("range-limited stories resolve earlier names, follow renames chronologically, and never share a context with another adventure", () => {
    const md = renderer(), events = [baseline,
        { kind: "changes", sequence: 2, clock, changes: [change(["name"], "Ada", "Ayla")] },
        { kind: "changes", sequence: 3, clock, changes: [change(["health", "current"], 20, 10)] }];
    const original = structuredClone(events), story = md.render({ name: "A", events, start: clock });
    assert.match(story, /Ayla Demir, 10 can kaybetti/);
    const other = md.render({ name: "B", events: [{ kind: "changes", sequence: 1, clock, changes: [change(["health", "current"], 50, 40)] }] });
    assert(!/Ada|Ayla|Gümüş Han/.test(other));
    assert.deepEqual(events, original);
});
test("catalog seeding, colors and false default flags never become fictional arrivals, resurrections or lost immortality", () => {
    const events = [baseline, { kind: "changes", sequence: 2, clock, changes: [
        { path: ["story", "game", "entityCards"], before: [], after: [{ id: "catalog-race", name: "Katalog Irkı", canonicalAlekrythaRace: true }], action: "add" },
        { path: ["groups", "groups"], before: [], after: [{ id: "catalog-group", name: "24 Irk", canonicalAlekrythaRaceGroup: true }], action: "add" },
        change(["identityAccent"], null, "#ffffff"), change(["containerSection"], null, "character"),
        change(["isDead"], null, false), change(["isImmortal"], null, false), change(["speciesCardId"], null, "catalog-race"),
    ] }];
    const story = renderer().render({ name: "A", events, start: clock });
    assert(!/24 Irk|identity accent|container section|ölümsüzlük mührünü bıraktı|hayata döndü|Katalog Irkı anlatıya katıldı/.test(story));
    assert.match(story, /Katalog Irkı/);
});
test("an empty story omits default setup, retired physics and presentation changes", () => {
    const events = [{ kind: "changes", sequence: 1, clock, changes: [
        { path: ["story", "days"], action: "add", before: null, after: {} },
        { path: ["story", "settings"], action: "edit", before: {}, after: { music: "test" } },
        change(["travelSpeed"], 1.4, 2), change(["avatarCrop"], null, { x: 50 }),
        change(["avatarCrop", "scale"], 1.7, 1.836), change(["sheetModules", "internal"], false, true),
    ] }];
    const md = renderer().render({ name: "A", events });
    assert.match(md, /anlatılacak bir olay kalmamıştı/);
    assert(!/settings|days|travelSpeed|avatarCrop/.test(md));
});
test("initial character facts become biographical sentences while retaining scores, skills and resources", () => {
    const entry = structuredClone(baseline), person = entry.baseline.characters.characters[0];
    Object.assign(person, { gender: "Kadın", age: 25, className: "Şifacı", stats: { durability: 8, balance: 8, agility: 12 },
        skillTree: { meslek: [{ name: "Şifa", desc: "Yaraları sarma sanatı.", exp: 5 }] }, canTeleport: true });
    const story = renderer().render({ name: "A", events: [entry] });
    assert.match(story, /Kadın olarak tanınıyordu, 25 yaşındaydı ve “Şifacı” sınıfından biriydi/);
    assert.match(story, /Canı 20\/20 düzeyindeydi/);
    assert.match(story, /Dayanıklılığı ve dengesi 8 düzeyindeydi/); assert.match(story, /Çevikliği 12 düzeyindeydi/);
    assert.match(story, /Yetenekleri arasında “Şifa” yer alıyordu\. Yaraları sarma sanatı\./);
    assert.match(story, /deneyimi 5 idi/); assert.match(story, /Işınlanma yeteneğine sahipti/);
    assert(!/Hakkında bilinenler|deneyim:|cinsiyet Kadın;|\bsecret-/.test(story));
});
