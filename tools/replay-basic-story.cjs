"use strict";
// Read only the synthetic native fixture; replay its persisted chronicle with the current formatter.
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto"), vm = require("node:vm");
const { DatabaseSync } = require("node:sqlite");
const root = path.resolve(__dirname, ".."), id = process.argv[2];
if (!/^native-[a-f0-9]{8}$/.test(id || "")) throw Error("A synthetic native fixture ID is required");
const base = path.join(root, "test-output", id), games = path.join(base, "Games");
if (!fs.existsSync(path.join(base, "source-provenance.json"))) throw Error("Native source provenance missing");
const database = fs.readdirSync(games, { recursive: true }).filter(name => name.endsWith("game.db"));
if (database.length !== 1) throw Error("Expected one synthetic adventure");
const file = path.join(games, database[0]), before = fs.readFileSync(file);
const db = new DatabaseSync(file, { readOnly: true });
const documents = new Map(db.prepare("SELECT document_key,json_text FROM documents").all().map(row => [row.document_key, JSON.parse(row.json_text)]));
db.close();
for (const row of documents.get("joa_committed_documents_v1")?.documents || []) documents.set(row.key, row.data);
const index = documents.get("chronicle"), events = [];
if (index?.schemaVersion !== 1) throw Error("Synthetic chronicle not found");
for (let n = 1; n <= index.pages; n++) events.push(...documents.get(`chronicle_${String(n).padStart(8, "0")}`).events);
const ctx = vm.createContext({}), sources = [];
for (const name of ["narrative-context", "narrative-language", "narrative-events", "markdown"]) {
    const relative = `Alekrythae.App/modules/chronicle/${name}.js`, source = fs.readFileSync(path.join(root, relative), "utf8");
    vm.runInContext(source, ctx, { filename: relative });
    sources.push({ name: relative, sha256: crypto.createHash("sha256").update(source).digest("hex") });
}
const name = documents.get("story")?.meta?.journeyName || "Sentetik Macera";
const story = ctx.AlekrythaeChronicleMarkdown.render({ name, events });
if (/```|<details>|Kayıt zamanı:|Önce:|Sonra:|containerKey|mvVoiceId|identity accent|container section|24 Irk anlatıya katıldı/.test(story))
    throw Error("Technical material leaked into the story");
const descriptions = (documents.get("characters")?.characters || [])
    .flatMap(record => Object.values(record.skillTree || {}).flatMap(skills => Array.isArray(skills) ? skills : []))
    .map(skill => skill.description || skill.desc || skill.lore).filter(Boolean);
for (const description of descriptions) if (!story.includes(ctx.AlekrythaeChronicleLanguage.text(description)))
    throw Error("A recorded skill description was omitted");
if (!fs.readFileSync(file).equals(before)) throw Error("Read-only replay modified its fixture database");
const output = path.join(root, process.argv.includes("--r222") ? "artifacts/basic-polish-acceptance" : "artifacts/basic-story-polish-acceptance");
fs.mkdirSync(output, { recursive: true });
if (process.argv.includes("--r222") && /ek bilgi ek bilgi|avatarCrop|futureEngineSecret/.test(story)) throw Error("Nested presentation metadata leaked into prose");
fs.writeFileSync(path.join(output, "synthetic-story.md"), story);
const report = { fixture: id, events: events.length, readOnly: true, checkedSkillDescriptions: descriptions.length, sources };
fs.writeFileSync(path.join(output, "story-replay.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ fixture: id, events: events.length, checkedSkillDescriptions: descriptions.length, bytes: Buffer.byteLength(story) }));
