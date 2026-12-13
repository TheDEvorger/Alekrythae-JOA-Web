"use strict";
// Real WebView2, trusted input: in Tavern, Ctrl + click on a speaker opens that character's sheet without sending the
// typed text; Escape returns to Tavern with the conversation and the unsent text intact (a sheet opened from Mevcudat returns to Mevcudat).
const fs = require("node:fs"), path = require("node:path");
module.exports = async function tavernSheet({ evaluate, wait, key, call, fixture }) {
    await wait("!!document.querySelector('.tavern-stage .speaker-chip')", "Tavern speaker");
    const before = await evaluate("document.querySelectorAll('.story-bubble-body').length");
    await evaluate("document.querySelector('#tavernTextInput').value='Ctrl tık mesaj göndermez'");
    const point = await evaluate(`(()=>{const r=document.querySelector('.tavern-stage .speaker-chip').getBoundingClientRect();
        return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    for (const type of ["mousePressed", "mouseReleased"])
        await call("Input.dispatchMouseEvent", { type, ...point, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1, modifiers: 2 });
    await wait("!!document.querySelector('.character-detail-open .character-detail-panel .tabBtn')", "sheet opened from Tavern");
    const opened = await evaluate(`({origin:window.__ALEK_RETURN_TO_JOA_AFTER_SHEET__?.origin,key:window.__ALEK_RETURN_TO_JOA_AFTER_SHEET__?.key,
        first:window.__basicFirstKey,messages:document.querySelectorAll('.story-bubble-body').length})`);
    if (opened.origin !== "tavern" || opened.key !== opened.first || opened.messages !== before)
        throw Error("Ctrl + click must open the speaker's sheet without speaking: " + JSON.stringify(opened));
    await evaluate("new Promise(r=>setTimeout(r,500))");
    await key("Escape", "Escape", 27);
    await wait(`!document.querySelector('.character-detail-open')&&window.__alekCurrentPrimarySurface==='tavern'&&
        !!document.querySelector('.tavern-stage')&&getComputedStyle(document.querySelector('#alekV2Shell')).display!=='none'`, "Escape returns to Tavern");
    const back = await evaluate(`({messages:document.querySelectorAll('.story-bubble-body').length,inventory:!!document.querySelector('.joa-inventory-page-shell'),
        composer:document.querySelector('#tavernTextInput')?.value??null})`);
    if (back.messages !== before || back.inventory || back.composer !== "Ctrl tık mesaj göndermez")
        throw Error("Tavern must return with its conversation and unsent text: " + JSON.stringify(back));
    await call("Page.captureScreenshot", { format: "png" }).then(r => fs.writeFileSync(path.join(fixture, "basic-tavern-sheet-return.png"), Buffer.from(r.data, "base64")));
    fs.writeFileSync(path.join(fixture, "basic-tavern-sheet.json"), JSON.stringify({ before, opened, back }, null, 2));
    await evaluate("document.querySelector('#tavernTextInput').value=''");
};
