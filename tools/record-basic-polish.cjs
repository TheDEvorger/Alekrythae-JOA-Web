"use strict";
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const root = path.resolve(__dirname, ".."), [before, after, transfer] = process.argv.slice(2);
for (const id of [before, after]) if (!/^native-[a-f\d]{8}$/.test(id || "")) throw Error("Synthetic native IDs required");
if (!/^transfer-[a-f\d]{8}$/.test(transfer || "")) throw Error("Synthetic transfer ID required");
const output = path.join(root, "artifacts/basic-polish-acceptance");
const read = file => JSON.parse(fs.readFileSync(file, "utf8"));
const hash = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const fixture = id => path.join(root, "test-output", id);
for (const id of [before, after]) if (!read(path.join(fixture(id), "basic-result.json")).ok) throw Error("Native acceptance failed");
const sources = read(path.join(fixture(after), "source-provenance.json"));
const changed = sources.filter(entry => hash(path.join(root, "Alekrythae.App", entry.name)) !== entry.sha256);
const replay = read(path.join(output, "story-replay.json"));
if (replay.fixture !== after || replay.readOnly !== true) throw Error("Current read-only replay required");
for (const entry of changed) {
    if (entry.name !== "modules/chronicle/narrative-events.js" || !replay.sources.some(source =>
        source.name === "Alekrythae.App/" + entry.name && source.sha256 === hash(path.join(root, source.name))))
        throw Error("Unverified post-acceptance source edit: " + entry.name);
}
fs.mkdirSync(output, { recursive: true });
for (const name of fs.readdirSync(fixture(after)).filter(name => /\.(png|json|md)$/.test(name) &&
    !["manifest.json", "test-host-options.json", "synthetic-story.md"].includes(name))) fs.copyFileSync(path.join(fixture(after), name), path.join(output, name));
fs.copyFileSync(path.join(fixture(after), "synthetic-story.md"), path.join(output, "browser-story.md"));
for (const name of ["wheel-metrics.json", "basic-render-budget.json", "source-provenance.json"])
    fs.copyFileSync(path.join(fixture(before), name), path.join(output, "before-" + name));
fs.copyFileSync(path.join(fixture(transfer), "result.json"), path.join(output, "native-transfer.json"));
fs.copyFileSync(path.join(root, "test-results-current.txt"), path.join(output, "js-tests.txt"));
const previous = read(path.join(root, ".quality/cleanup-20261116.json")).protectedHashes;
const protectedFiles = {};
for (const [name] of Object.entries(previous).filter(([name]) => /^(Assets|Data|Games|Musics|Templates)\//.test(name))) {
    const file = path.join(root, name); if (!fs.existsSync(file)) throw Error("Missing protected file: " + name);
    protectedFiles[name] = hash(file);
}
const baseline = read(path.join(fixture(before), "wheel-metrics.json")), current = read(path.join(fixture(after), "wheel-metrics.json"));
const desktop = read(path.join(fixture(after), "host-window.json"));
if (!desktop.actual.startsWith("JOA-Test-") || desktop.actual !== desktop.expectedDesktop) throw Error("Private desktop mismatch");
const audit = { revision: 222, before, after, transfer, finalSourcesMatchExceptReplayedFormatter: true, jsTests: 186,
    postNativeChanges: changed.map(entry => entry.name), postNativeVerification: "Read-only replay of accepted native SQLite with current formatter; nested crop fields stay in storage only.",
    userDataUsedAsFixture: false, privateDesktop: desktop, wheel: { before: baseline, after: current },
    protectedFiles, testInjection: ["private Core host and synthetic records", "error listeners", "MD Blob capture", "audio observation",
        "synthetic portrait seeded through production bridge; trusted CDP wheel and crop apply"],
    limitation: "Private-desktop frame timings and scoped GPU samples are observations, not a universal GPU-percentage or FPS guarantee." };
fs.writeFileSync(path.join(output, "audit.json"), JSON.stringify(audit, null, 2) + "\n");
console.log(JSON.stringify({ output, sources: sources.length, protectedFiles: Object.keys(protectedFiles).length, wheel: audit.wheel }));
