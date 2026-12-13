"use strict";
const fs = require("node:fs"), path = require("node:path");
// The shared GPU rail must never present a frame drawn for an older bar size. Reproduce the reported case:
// the bars resize while their render tasks are not running (inactive renderer), then compare frame and bar sizes.
module.exports = async function verifyResourceLayout({ evaluate, call, fixture }) {
    const read = () => evaluate(`(()=>{const dpr=Math.min(devicePixelRatio||1,2);
        return [...document.querySelectorAll('.vertical-resource-meter .energy-flow-canvas')].map(c=>({kind:c.dataset.kind,
            renderer:c.dataset.resourceRenderer||'',frame:c.height,bar:Math.round(c.getBoundingClientRect().height*dpr)}));})()`);
    const aligned = bars => bars.length === 4 && bars.every(bar => bar.renderer === "webgl2-shared" && Math.abs(bar.frame - bar.bar) <= 1);
    const headings = display => evaluate(`document.querySelectorAll('.vertical-resource-heading').forEach(n=>${display
        ? "n.style.setProperty('display','none','important')" : "n.style.removeProperty('display')"})`);
    const settle = ms => new Promise(resolve => setTimeout(resolve, ms));
    const initial = await read();
    if (!aligned(initial)) throw Error("Resource rail frames are not aligned on open: " + JSON.stringify(initial));
    await headings(true); await settle(900);
    const collapsed = await read();
    await evaluate("window.__ALEK_RENDERER__.setAppActive(false)");
    let paused;
    try {
        await headings(false); await settle(700);
        paused = await read();
        await call("Page.captureScreenshot", { format: "png" })
            .then(r => fs.writeFileSync(path.join(fixture, "resource-layout-paused.png"), Buffer.from(r.data, "base64")));
    } finally {
        await headings(false);
        await evaluate("window.__ALEK_RENDERER__.setAppActive(true)");
    }
    await settle(500);
    const resumed = await read();
    const report = { initial, collapsed, paused, resumed };
    fs.writeFileSync(path.join(fixture, "resource-layout.json"), JSON.stringify(report, null, 2));
    if (!(collapsed[0].bar > initial[0].bar && aligned(collapsed) && aligned(paused) && aligned(resumed)))
        throw Error("Resource rail presented a frame for an old bar size: " + JSON.stringify(report));
};
