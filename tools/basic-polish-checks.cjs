"use strict";
const fs = require("node:fs"), path = require("node:path");
async function cards({ evaluate, click, key, wait, call, fixture }) {
    // Seed only this private fixture through the production bridge; interaction uses trusted CDP input.
    await evaluate(`window.__ALEK_LEGACY_BRIDGE__.updateJoAEntity(window.__basicFirstKey,
        {avatar:'Assets/meggy.png',avatarCrop:{x:30,y:20,scale:1.7}})`);
    await evaluate("window.__alekOpenJoAInventoryPage()");
    await wait("!!document.querySelector('.joa-tree-portrait img')", "saved circular card portrait");
    const original = await evaluate(`(()=>{const img=document.querySelector('.joa-tree-portrait img'),row=img.closest('.joa-tree-row'),
        portrait=img.parentElement,r=row.getBoundingClientRect(),p=portrait.getBoundingClientRect();return {height:r.height,
        portrait:p.width,fits:p.top>=r.top&&p.bottom<=r.bottom,crop:getComputedStyle(img).getPropertyValue('--crop-scale'),loaded:img.complete&&img.naturalWidth>0};})()`);
    if (!original.fits || original.height < 90 || original.portrait < 80 || original.crop !== "1.7") throw Error("Card geometry/crop mismatch: " + JSON.stringify(original));
    const layout = await evaluate(`(()=>{const row=document.querySelector('.joa-tree-portrait img').closest('.joa-tree-row');
        const box=selector=>{const r=row.querySelector(selector).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};};
        return {given:box('.joa-tree-given'),mark:box('.joa-tree-name-mark'),surname:box('.joa-tree-surname'),
            nickname:box('.joa-tree-copy small'),copy:box('.joa-tree-copy'),portrait:box('.joa-tree-glyph'),tavern:box('.joa-tree-tavern-speaker')};})()`);
    if (!(layout.given.bottom <= layout.mark.top && layout.mark.bottom <= layout.surname.top &&
        layout.surname.bottom <= layout.nickname.top && layout.portrait.right <= layout.copy.left && layout.copy.right <= layout.tavern.left))
        throw Error("Expected portrait, four-line identity, then Tavern: " + JSON.stringify(layout));
    // Detached clones measure width only; saved records are untouched.
    const widths = await evaluate(`(()=>{const row=document.querySelector('.joa-tree-portrait img').closest('.joa-tree-row');
        const measure=given=>{const n=row.cloneNode(true);n.removeAttribute('data-key');n.querySelector('.joa-tree-given').textContent=given;
            n.querySelector('.joa-tree-surname').textContent='Su';n.querySelector('.joa-tree-copy small').textContent='Yolcu';row.parentElement.append(n);
            const c=n.querySelector('.joa-tree-copy').getBoundingClientRect(),t=n.querySelector('.joa-tree-tavern-speaker').getBoundingClientRect();
            const g=n.querySelector('.joa-tree-glyph').getBoundingClientRect();
            const result={width:n.getBoundingClientRect().width,clear:c.right<=t.left,gaps:[c.left-g.right,t.left-c.right]};n.remove();return result;};
        return {short:measure('Ada'),long:measure('Ada'.repeat(24))};})()`);
    const tight = sizes => sizes.gaps.every(gap => gap >= 0 && gap <= 16);
    if (!(widths.short.width <= 440 && widths.long.width > widths.short.width + 200 && widths.short.clear && widths.long.clear &&
        tight(widths.short) && tight(widths.long)))
        throw Error("Card width must stay compact and grow only for long identity: " + JSON.stringify(widths));
    layout.widths = widths;
    await wait("document.querySelector('.joa-tree-portrait img').naturalWidth>0", "portrait image loaded");
    const cursor = { x: 450, y: 450 };
    const anchor = () => evaluate(`(()=>{const r=document.querySelector('.joa-inventory-tree-track').getBoundingClientRect(),
        m=new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.joa-inventory-tree-track')).transform);
        return {scale:m.a,x:(${cursor.x}-r.left)/m.a,y:(${cursor.y}-r.top)/m.a};})()`);
    const before = await anchor();
    await call("Input.dispatchMouseEvent", { type: "mouseWheel", ...cursor, deltaX: 0, deltaY: -180 });
    await wait("document.querySelector('.basic-zoom-value').textContent!=='100%'", "wheel zoom");
    const zoomed = await anchor();
    if (zoomed.scale <= 1 || Math.abs(before.x - zoomed.x) > .05 || Math.abs(before.y - zoomed.y) > .05)
        throw Error("Wheel failed cursor anchoring: " + JSON.stringify({ before, zoomed }));
    await call("Input.dispatchMouseEvent", { type: "mouseWheel", ...cursor, deltaX: 0, deltaY: 180 });
    await click(".basic-home");
    if (!await evaluate("document.querySelector('.basic-zoom-value').textContent==='100%'")) throw Error("Home did not reset zoom");
    await evaluate("window.__ALEK_LEGACY_BRIDGE__.openJoAEntitySheet(window.__basicFirstKey,{origin:'inventory'})");
    await click("#headerFlowSaveBtn"); await wait("!!document.querySelector('.alek-pawn-crop-modal')", "portrait editor");
    const rect = await evaluate(`(()=>{const r=document.querySelector('.alek-pawn-crop-view').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await call("Input.dispatchMouseEvent", { type: "mouseWheel", ...rect, deltaX: 0, deltaY: -120 });
    await wait("Number(document.querySelector('[data-crop-scale]').value)>1.7", "crop wheel zoom");
    await click("[data-crop-apply]"); await wait("!document.querySelector('.alek-pawn-crop-modal')", "crop saved");
    const saved = await evaluate("window.__ALEK_LEGACY_BRIDGE__.getJoAEntityDetail(window.__basicFirstKey).avatarCrop");
    if (saved.scale <= 1.7) throw Error("Crop did not persist");
    await key("Escape", "Escape", 27); await wait("!!document.querySelector('.joa-tree-portrait img')", "portrait returns");
    await call("Page.captureScreenshot", { format: "png" }).then(r => fs.writeFileSync(path.join(fixture, "basic-large-cards.png"), Buffer.from(r.data, "base64")));
    await click('[data-basic="export"]'); await wait("!!document.querySelector('.basic-transfer-panel')", "backup explanation");
    if (!await evaluate("document.querySelector('.basic-transfer-panel').textContent.includes('.alekdata')")) throw Error("Backup format missing");
    await key("Escape", "Escape", 27);
    fs.writeFileSync(path.join(fixture, "basic-cards.json"), JSON.stringify({ original, layout, before, zoomed, saved, trustedWheel: true }, null, 2));
}
async function scope({ evaluate, fixture }) {
    const result = await evaluate(`(async()=>{
        const scope=document.querySelector('#alekLegacyMainPanel'),governor=window.__ALEK_RESOURCE_GOVERNOR__,renderer=window.__ALEK_RENDERER__;
        const initial=renderer.stats();governor.pauseScope(scope);const paused=renderer.stats();
        await new Promise(r=>setTimeout(r,250));governor.resumeScope(scope);const resumed=renderer.stats();
        return {initial,paused,resumed};})()`);
    if (result.initial.runnable < 1 || result.paused.runnable >= result.initial.runnable || result.resumed.runnable !== result.initial.runnable)
        throw Error("Native render tasks ignore scope pause: " + JSON.stringify(result));
    fs.writeFileSync(path.join(fixture, "basic-scope-budget.json"), JSON.stringify(result, null, 2));
}
module.exports = { cards, scope };
