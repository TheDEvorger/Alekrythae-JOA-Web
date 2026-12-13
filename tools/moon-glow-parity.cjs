"use strict";
// Pixel parity of the pre-filtered moon (moon-glow.js) against the original live CSS filter, in the real private host.
// Every animation is frozen at the same time; sparks are hidden; live and baked screenshots are compared.
// Usage: node tools/moon-glow-parity.cjs [--out artifacts/basic-gpu-survey/moon-parity]
const fs = require("node:fs"), path = require("node:path");
const { launch } = require("./native-host.cjs"), { toSurface } = require("./basic-surfaces.cjs"), { decode, diff } = require("./png-diff.cjs");
const argument = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const out = path.resolve(__dirname, "..", argument("--out") || "artifacts/basic-gpu-survey/moon-parity");
const TIMES = [0, 467, 933, 1400, 1867, 2333];
async function shot(host) { return Buffer.from((await host.call("Page.captureScreenshot", { format: "png" })).data, "base64"); }
async function compare(host, surface, report, { hover = false } = {}) {
    await host.evaluate(`(()=>{const s=document.createElement('style');s.id='parity-style';
        s.textContent='.alek-opening-spark-field{visibility:hidden!important}';document.head.append(s);})()`);
    if (hover) {
        await host.call("DOM.enable"); await host.call("CSS.enable");
        const doc = await host.call("DOM.getDocument", { depth: 1 });
        const { nodeId } = await host.call("DOM.querySelector", { nodeId: doc.root.nodeId, selector: ".alek-opening-moon" });
        await host.call("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: ["hover"] });
    }
    for (const time of TIMES) {
        // The ambient clock would keep advancing the frozen animations; hand them back first.
        await host.evaluate(`(()=>{const splash=document.querySelector('.alek-cosmic-opening');splash.__alekAmbient?.release();
            splash.querySelectorAll('*').forEach(n=>n.getAnimations().forEach(a=>{a.pause();a.currentTime=${time + 20000};}));
            splash.__alekMoonGlow?.dispose();})()`);
        await host.delay(250);
        const live = await shot(host);
        await host.evaluate(`(()=>{const splash=document.querySelector('.alek-cosmic-opening');window.AlekrythaeMoonGlow.attach(splash);})()`);
        await host.wait("document.querySelector('.alek-cosmic-opening').__alekMoonGlow?.state().baked", "baked moon");
        await host.delay(250);
        const baked = await shot(host);
        const box = await host.evaluate(`(()=>{const r=document.querySelector('.alek-moon-bake').getBoundingClientRect(),d=devicePixelRatio;
            return {x:r.x*d,y:r.y*d,width:r.width*d,height:r.height*d,key:document.querySelector('.alek-cosmic-opening').__alekMoonGlow.state().key};})()`);
        const a = decode(live), b = decode(baked);
        const entry = { surface, hover, time, key: box.key, moonRegion: diff(a, b, box), screen: diff(a, b) };
        report.cases.push(entry);
        console.log(`${surface}${hover ? "+hover" : ""} t=${time} ` + JSON.stringify(entry.moonRegion));
        if (time === TIMES[0]) {
            fs.writeFileSync(path.join(out, `${surface}${hover ? "-hover" : ""}-live.png`), live);
            fs.writeFileSync(path.join(out, `${surface}${hover ? "-hover" : ""}-baked.png`), baked);
        }
    }
    await host.evaluate("document.getElementById('parity-style')?.remove()");
}
async function run() {
    fs.mkdirSync(out, { recursive: true });
    const report = { date: new Date().toISOString(), method: "Real private host, synthetic data. All splash animations frozen at the same time, " +
        "sparks hidden; live original CSS vs pre-filtered moon, max channel difference per pixel (0-255).", cases: [] };
    for (const [surface, hover] of [["opening", false], ["opening", true], ["farewell", false]].slice(0, Number(argument("--cases") || 3))) {
        const host = await launch({ timeoutSeconds: 600 });
        try { await toSurface(host, surface); await compare(host, surface, report, { hover }); }
        catch (error) { report.error = String(error.stack || error); console.error(report.error); }
        finally { await host.close({ exitThroughFarewell: surface !== "opening" }).catch(() => false); }
    }
    report.worst = report.cases.reduce((worst, c) => ({ max: Math.max(worst.max, c.moonRegion.max), over8: Math.max(worst.over8, c.moonRegion.over8),
        meanMax: Math.max(worst.meanMax, c.moonRegion.mean) }), { max: 0, over8: 0, meanMax: 0 });
    fs.writeFileSync(path.join(out, "moon-parity.json"), JSON.stringify(report, null, 2));
    console.log("worst", JSON.stringify(report.worst));
    if (report.error) process.exitCode = 1;
}
run();
