"use strict";
// A/B GPU experiments on one surface of the real private Core/WebView2 host (synthetic data).
// Usage: node tools/gpu-experiment.cjs --surface opening|farewell|sheet|wheel|tavern --plan <file.cjs> [--label x]
// The plan exports [{ name, css?, js? }]; each runs alone after the original, then is removed again.
const fs = require("node:fs"), path = require("node:path");
const { launch } = require("./native-host.cjs"), gpuSample = require("./private-gpu-sample.cjs");
const { toSurface } = require("./basic-surfaces.cjs");
const argument = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const surface = argument("--surface") || "opening", label = argument("--label") || surface;
const plan = require(path.resolve(argument("--plan")));
const out = path.resolve(__dirname, "..", argument("--out") || "artifacts/basic-gpu-survey/experiments");
const repeats = Number(argument("--repeats") || 1);
async function measure(host, name) {
    await host.delay(900);
    await host.call("Performance.enable");
    const metric = async () => Object.fromEntries((await host.call("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
    const before = await metric(), started = Date.now(), gpu = await gpuSample(host.hostPid, { samples: 5 });
    const after = await metric(), seconds = (Date.now() - started) / 1000;
    const result = { name, gpuMean: gpu.meanEnginePercent, gpuSamples: (gpu.samples || []).map(s => s.maxEnginePercent),
        taskMsPerSecond: Math.round((after.TaskDuration - before.TaskDuration) / seconds * 10000) / 10,
        styleRecalcsPerSecond: Math.round((after.RecalcStyleCount - before.RecalcStyleCount) / seconds * 10) / 10 };
    console.log(`${name.padEnd(34)} GPU ${String(result.gpuMean?.toFixed?.(1)).padStart(5)} %  [${result.gpuSamples}]  task ${result.taskMsPerSecond} ms/s`);
    return result;
}
async function run() {
    fs.mkdirSync(out, { recursive: true });
    const host = await launch({ timeoutSeconds: 900 }), results = [];
    let ok = false;
    try {
        await toSurface(host, surface);
        for (let round = 0; round < repeats; round++) for (const step of [{ name: "original" }, ...plan]) {
            await host.evaluate(`(()=>{document.getElementById('gpu-x-style')?.remove();
                const s=document.createElement('style');s.id='gpu-x-style';s.textContent=${JSON.stringify(step.css || "")};document.head.append(s);
                ${step.js || ""}})()`);
            results.push(await measure(host, step.name));
            if (process.argv.includes("--shots")) await host.screenshot(path.join(out, `${label}-${step.name}.png`));
            await host.evaluate(`(()=>{document.getElementById('gpu-x-style')?.remove();${step.undo || ""}})()`);
        }
        ok = !(await host.evaluate("window.__basicErrors")).length;
    } catch (error) { console.error(String(error.stack || error)); }
    finally {
        await host.close({ exitThroughFarewell: surface !== "opening" }).catch(() => false);
        fs.writeFileSync(path.join(out, `${label}.json`), JSON.stringify({ surface, label, date: new Date().toISOString(), ok, results }, null, 2));
        if (!ok) process.exitCode = 1;
    }
}
run();
