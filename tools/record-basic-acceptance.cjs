"use strict";
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const root = path.resolve(__dirname, ".."), output = path.join(root, "artifacts/basic-story-acceptance");
const [full, help, transfer] = process.argv.slice(2);
for (const name of [full, help, transfer]) if (!/^(native|transfer)-[a-f0-9]{8}$/.test(name || "")) throw Error("Synthetic fixture IDs required");
const file = relative => path.join(root, relative), read = relative => JSON.parse(fs.readFileSync(file(relative), "utf8"));
const hash = relative => crypto.createHash("sha256").update(fs.readFileSync(file(relative))).digest("hex");
fs.mkdirSync(output, { recursive: true });
const previous = read(".quality/cleanup-20261116.json").protectedHashes;
const protectedEntries = Object.entries(previous).filter(([name]) => /^(Assets|Data|Games|Musics|Templates)\//.test(name));
const firstTestAt = fs.readdirSync(file("test-output")).filter(name => /^native-[a-f0-9]{8}$/.test(name))
    .map(name => fs.statSync(file(`test-output/${name}/native-smoke.alek`)).mtimeMs).sort((a, b) => a - b)[0];
const differences = protectedEntries.filter(([name, sha]) => hash(name) !== sha).map(([name]) => ({
    name, sha256: hash(name), modifiedAt: fs.statSync(file(name)).mtime.toISOString(),
    predatesFirstNativeTest: fs.statSync(file(name)).mtimeMs < firstTestAt,
}));
if (differences.some(row => !row.predatesFirstNativeTest)) throw Error("Protected file changed during tests; inspect before proceeding");
const rendering = ["modules/application/native-renderer.module.js", "modules/application/rendering/resource-flow.js", "modules/application/rendering/frame-clock.js"]
    .map(name => ({ name, sha256: hash("Alekrythae.App/" + name),
        unchanged: hash("Alekrythae.App/" + name) === previous["Alekrythae.App/" + name] }));
if (rendering.some(row => !row.unchanged)) throw Error("Animation renderer modified");
const copy = (source, name) => fs.copyFileSync(file(source), path.join(output, name));
for (const name of fs.readdirSync(file("test-output/" + full)).filter(name => /\.(json|png|md)$/.test(name) &&
    !["manifest.json", "test-host-options.json"].includes(name))) copy(`test-output/${full}/${name}`, name);
for (const name of ["basic-result.json", "source-provenance.json", "host-isolation.json"])
    copy(`test-output/${help}/${name}`, "final-help-" + name);
copy(`test-output/${help}/basic-help.png`, "basic-help.png");
copy(`test-output/${transfer}/result.json`, "native-transfer.json");
copy("test-results-current.txt", "js-tests.txt");
if (fs.existsSync(file("test-output/native-1dff4088/wheel-metrics.json")))
    copy("test-output/native-1dff4088/wheel-metrics.json", "baseline-wheel.json");
const changedAfterFull = read(`test-output/${full}/source-provenance.json`)
    .filter(row => hash("Alekrythae.App/" + row.name) !== row.sha256).map(row => row.name);
if (changedAfterFull.some(name => name !== "modules/chronicle/dialogs.css")) throw Error("Unexpected post-acceptance edit");
const final = read(`test-output/${help}/source-provenance.json`);
if (final.some(row => hash("Alekrythae.App/" + row.name) !== row.sha256)) throw Error("Final source provenance mismatch");
for (const id of [full, help]) if (!read(`test-output/${id}/basic-result.json`).ok) throw Error("Native acceptance failed");
const audit = { revision: 220, protectedFiles: protectedEntries.length, matchedPreviousCleanup: protectedEntries.length - differences.length,
    priorCleanupDifferences: differences, protectedFilesModifiedDuringNativeTests: false, rendering, fullNative: full, finalHelp: help,
    changedAfterFull, finalSourceMatches: true, transfer, jsTests: 172,
    testInjection: ["fixture error listeners", "private synthetic Core host/data", "MD Blob capture instead of native Save dialog", "audio play observation"],
    limitation: "Private-desktop GPU counters cover the synthetic process only; settling and cache release also affect samples. No universal GPU-percent reduction is claimed." };
fs.writeFileSync(path.join(output, "audit.json"), JSON.stringify(audit, null, 2) + "\n");
console.log(JSON.stringify({ output, files: fs.readdirSync(output).length, protectedFiles: audit.protectedFiles, priorDifferences: differences.length }));
