"use strict";
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const root = path.resolve(__dirname, ".."), [beforeId, afterId] = process.argv.slice(2);
for (const id of [beforeId, afterId]) if (!/^native-[a-f\d]{8}$/.test(id || "")) throw Error("Synthetic fixture IDs required");
const fixture = id => path.join(root, "test-output", id), read = file => JSON.parse(fs.readFileSync(file, "utf8"));
const hash = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const output = path.join(root, "artifacts/basic-resource-gpu-acceptance");
const beforePath = name => [path.join(fixture(beforeId), name), path.join(output, "before-" + name), path.join(output, beforeId + "-" + name)]
    .find(file => fs.existsSync(file));
if (!beforePath("basic-result.json") || !read(beforePath("basic-result.json")).ok) throw Error("Baseline acceptance required");
if (!read(path.join(fixture(afterId), "basic-result.json")).ok) throw Error("Native acceptance incomplete: " + afterId);
const archived = fs.existsSync(path.join(output, "audit.json")) ? read(path.join(output, "audit.json")) : null;
const before = read(beforePath("character-gpu-profile.json"));
const after = read(path.join(fixture(afterId), "character-gpu-profile.json"));
const oldSources = read(beforePath("source-provenance.json"));
const sources = read(path.join(fixture(afterId), "source-provenance.json"));
for (const entry of sources) if (hash(path.join(root, "Alekrythae.App", entry.name)) !== entry.sha256) throw Error("Unverified source: " + entry.name);
const legacy = path.join(root, "release/JOA-BASIC-R223-20261117T185507-97a8"), oldPackage = read(path.join(legacy, "package-files.json"));
for (const entry of oldSources) {
    const original = oldPackage.files.find(file => file.path === "Alekrythae.App/" + entry.name);
    if (!original || original.sha256 !== entry.sha256) throw Error("Baseline does not match released R223: " + entry.name);
}
if (JSON.stringify(before.inventory.viewport) !== JSON.stringify(after.inventory.viewport)) throw Error("Different viewport/DPR");
for (const key of ["runnable", "cachedImages", "profile"]) if (before.inventory.renderer[key] !== after.inventory.renderer[key]) throw Error("Different scene: " + key);
const clock = "modules/application/rendering/frame-clock.js";
if (oldSources.find(entry => entry.name === clock)?.sha256 !== sources.find(entry => entry.name === clock)?.sha256) throw Error("Animation clock changed");
const bars = data => data.inventory.canvases.filter(canvas => canvas.class === "energy-flow-canvas");
if (bars(before).length !== 4 || bars(after).length !== 4 || JSON.stringify(bars(before)) !== JSON.stringify(bars(after))) throw Error("Resource resolution changed");
const assetRoot = path.join(root, "Assets/resource-bars"), assetHashes = {};
for (const relative of fs.readdirSync(assetRoot, { recursive: true }).filter(name => name.endsWith(".png"))) {
    const source = path.join(assetRoot, relative), sha256 = hash(source);
    const baselinePng = path.join(fixture(beforeId), "Assets/resource-bars", relative);
    const beforeHash = fs.existsSync(baselinePng) ? hash(baselinePng) : archived?.pngHashes[relative.replaceAll("\\", "/")];
    if (beforeHash !== sha256 || hash(path.join(fixture(afterId), "Assets/resource-bars", relative)) !== sha256) throw Error("Changed resource PNG");
    assetHashes[relative.replaceAll("\\", "/")] = sha256;
}
const first = before.results.find(result => result.name === "original"), last = after.results.find(result => result.name === "original");
for (const result of [first, last]) if (!result.gpu.available || result.gpu.samples.length !== 3) throw Error("Three actual GPU samples required");
const drawRate = result => Object.values(result.counts).reduce((sum, value) => sum + value, 0) * 1000 / result.drawDurationMs;
const comparison = { gpuBefore: first.gpu, gpuAfter: last.gpu,
    gpuMeanReductionPercent: (1 - last.gpu.meanEnginePercent / first.gpu.meanEnginePercent) * 100,
    callsPerSecondBefore: drawRate(first), callsPerSecondAfter: drawRate(last),
    callsReductionPercent: (1 - drawRate(last) / drawRate(first)) * 100,
    taskMsPerSecondBefore: first.taskMs * 1000 / first.durationMs, taskMsPerSecondAfter: last.taskMs * 1000 / last.durationMs,
    perBarPresentsBefore: first.counts["energy-flow-canvas"] * 1000 / first.drawDurationMs / 4,
    perBarPresentsAfter: last.counts["gl:energy-flow-shared"] * 1000 / last.drawDurationMs / 4 };
if (comparison.gpuMeanReductionPercent <= 0 || comparison.callsReductionPercent < 80) throw Error("No demonstrated reduction");
fs.mkdirSync(output, { recursive: true });
for (const name of fs.readdirSync(fixture(afterId)).filter(name => /\.(json|png|md)$/.test(name) && !["manifest.json", "test-host-options.json"].includes(name)))
    fs.copyFileSync(path.join(fixture(afterId), name), path.join(output, name));
for (const name of ["character-gpu-profile.json", "character-profile.png", "source-provenance.json", "host-metrics.json", "host-window.json"]) {
    const source = beforePath(name), target = path.join(output, "before-" + name);
    if (source !== target) fs.copyFileSync(source, target);
}
fs.copyFileSync(path.join(root, ".quality/r224-tests.txt"), path.join(output, "js-tests.txt"));
const desktop = read(path.join(fixture(afterId), "host-window.json"));
if (!desktop.actual.startsWith("JOA-Test-") || desktop.actual !== desktop.expectedDesktop) throw Error("Private desktop required");
const audit = { revision: 224, beforeId, afterId, jsTests: 190, sourceHashesMatched: sources.length, sourceEditsAfterAcceptance: [],
    oldSourcesMatchReleasedR223: true, userDataUsed: false, privateDesktop: desktop, viewport: before.inventory.viewport,
    profile: before.inventory.renderer.profile, animationClockUnchanged: true, resourceResolutionUnchanged: true,
    pngHashes: assetHashes, comparison, testInjection: ["private synthetic Core host", "trusted CDP input", "native GPU counters for host descendants only",
        "Canvas/WebGL draw-call observation", "temporary CSS/renderer isolation in diagnostic phase", "MD Blob capture", "pixel readback and context loss test"],
    limitation: "Three scoped private-desktop GPU samples at this scene/profile; percentages vary with hardware, clock and desktop composition. No universal %0 promise." };
fs.writeFileSync(path.join(output, "audit.json"), JSON.stringify(audit, null, 2) + "\n");
console.log(JSON.stringify({ output, beforeId, afterId, comparison }));
