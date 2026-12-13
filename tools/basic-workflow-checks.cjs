"use strict";
const fs = require("node:fs"), path = require("node:path");
async function shortcuts({ evaluate, click, key, wait, call, fixture }) {
    await click(".basic-help");
    await wait("!!document.querySelector('.basic-shortcut-panel')", "compact shortcuts");
    if (!await evaluate(`(()=>{const n=document.querySelector('.basic-shortcut-panel');return n.textContent.includes('Dakika')&&
        !/F2|F3|F4|GPT|Map/.test(n.textContent)&&n.getBoundingClientRect().width<900&&
        Math.abs(n.getBoundingClientRect().x+n.getBoundingClientRect().width/2-innerWidth/2)<10;})()`)) throw Error("Shortcut content/layout is stale");
    await call("Page.captureScreenshot", { format: "png" }).then(r => fs.writeFileSync(path.join(fixture, "basic-help.png"), Buffer.from(r.data, "base64")));
    await key("Escape", "Escape", 27);
    await wait("!document.querySelector('.shortcut-atlas-shade')", "Escape closes shortcuts");
    await click(".basic-help"); await click(".basic-shortcut-panel header button");
    await wait("!document.querySelector('.shortcut-atlas-shade')", "button closes shortcuts");
    const cursor = await evaluate(`({normal:getComputedStyle(document.querySelector('.basic-home')).cursor,
        pan:getComputedStyle(document.querySelector('.joa-inventory-tree')).cursor,
        hidden:getComputedStyle(document.querySelector('#alekV2Shell')).visibility})`);
    if (!cursor.normal.includes("action.svg") || !cursor.pan.includes("pan.svg") || cursor.hidden !== "hidden")
        throw Error("Custom cursors or hidden-background budget missing: " + JSON.stringify(cursor));
    fs.writeFileSync(path.join(fixture, "basic-cursors.json"), JSON.stringify(cursor, null, 2));
    if (!await evaluate("document.querySelector('.basic-tavern img').src.endsWith('/Assets/meggy.png')"))
        throw Error("Tavern must use its Meggy portrait, not the closing moon");
    for (const event of [
        { type: "mousePressed", x: 650, y: 550, button: "middle", buttons: 4, clickCount: 1 },
        { type: "mouseMoved", x: 1350, y: 650, button: "none", buttons: 4 },
        { type: "mouseReleased", x: 1350, y: 650, button: "middle", buttons: 0, clickCount: 1 },
    ]) await call("Input.dispatchMouseEvent", event);
    if (!await evaluate("new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.joa-inventory-tree-track')).transform).m41>500"))
        throw Error("Mevcudat pan is still clamped to the content bounds");
    await click(".basic-home");
    await key("t", "KeyT", 84);
    await wait("!!document.querySelector('.basic-clock-panel')", "T story clock");
    if (await evaluate("document.querySelectorAll('[data-time-unit]').length") !== 5) throw Error("Five time units are required");
    await key("Escape", "Escape", 27);
    await wait("!document.querySelector('.basic-clock-panel')", "story clock closes");
}
async function advance({ evaluate, click, key, wait, call }) {
    const before = await evaluate("window.__ALEK_LEGACY_BRIDGE__.getAdventureInfo().gameTime");
    await key("t", "KeyT", 84); await click('[data-time-unit="minutes"]');
    await call("Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA", modifiers: 2, windowsVirtualKeyCode: 65 });
    await call("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA", modifiers: 2, windowsVirtualKeyCode: 65 });
    await call("Input.insertText", { text: "5" });
    await click(".alek-v2-modal-actions .primary");
    await wait("!document.querySelector('.basic-clock-panel')", "five minutes saved");
    if (await evaluate("window.__ALEK_LEGACY_BRIDGE__.getAdventureInfo().gameTime") === before) throw Error("T failed to advance game time");
    if (!await evaluate("JSON.stringify(window.__manualRead())===JSON.stringify(window.__manualExpected)")) throw Error("T modified resources");
}
async function sheetLayout({ evaluate, call, fixture }) {
    await evaluate("new Promise(r=>setTimeout(r,350))");
    const layout = await evaluate(`(()=>{const host=document.querySelector('#btnGroup'),tabs=[...host.querySelectorAll('.tabBtn')];
        const rect=host.getBoundingClientRect(),last=tabs.at(-1).getBoundingClientRect();return {count:tabs.length,
        columns:getComputedStyle(host).gridTemplateColumns.split(' ').length,trailingGap:rect.right-last.right,
        widths:tabs.map(tab=>tab.getBoundingClientRect().width)};})()`);
    if (layout.count !== 5 || layout.columns !== 5 || Math.abs(layout.trailingGap) > 5)
        throw Error("A vacant sixth character tab still occupies space: " + JSON.stringify(layout));
    fs.writeFileSync(path.join(fixture, "basic-character-tabs.json"), JSON.stringify(layout, null, 2));
    await call("Page.captureScreenshot", { format: "png" }).then(r => fs.writeFileSync(path.join(fixture, "basic-character-tabs.png"), Buffer.from(r.data, "base64")));
}
async function quests({ evaluate, click, key, wait, call }) {
    await evaluate("window.__ALEK_LEGACY_BRIDGE__.openJoAEntitySheet(window.__basicFirstKey,{origin:'inventory'})");
    // Let the sheet's opening layout finish before delivering trusted input to its tab strip.
    await evaluate("new Promise(r=>setTimeout(r,600))");
    await click('.tabBtn[data-tab="gorevler"]');
    await wait("!!document.querySelector('.acc-main > span')", "quest tab content");
    await click(".acc-main > span");
    await wait("document.querySelector('#qmain_0')?.style.display==='flex'", "quest category expanded");
    await click(".addItemBtn");
    await click("#edTitle"); await call("Input.insertText", { text: "BASIC Chronicle Quest" });
    await click("#newTskInp"); await call("Input.insertText", { text: "BASIC checkbox step" }); await click("#addTskBtn");
    await wait("!!document.querySelector('.cbTask')", "new quest step persisted");
    await click(".cbTask");
    await wait("document.querySelector('.cbTask').checked", "quest checked");
    await click(".cbTask");
    await wait("!document.querySelector('.cbTask').checked", "quest unchecked");
    await key("Escape", "Escape", 27);
    await wait("!window.__alekHasHardBlockingWindow?.()", "quest sheet closed");
}
async function markdown({ evaluate, click, key, wait, call, fixture }) {
    // Fixture-only: capture the generated Blob and avoid a native Save dialog on the private desktop.
    await evaluate(`window.__basicAnchorClick=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){
        if(this.download.endsWith('.md')){window.__basicMDPromise=fetch(this.href).then(r=>r.text());return;}
        return window.__basicAnchorClick.call(this);};`);
    try {
        await click('[data-basic="chronicle"]');
        await wait("!!document.querySelector('.basic-chronicle-panel')", "MD range dialog");
        if (!await evaluate(`(()=>{const n=document.querySelector('.basic-chronicle-panel');return n.textContent.includes('En başından')&&
            n.textContent.includes('En son')&&n.querySelectorAll('select').length===2;})()`)) throw Error("MD date range options missing");
        await click(".basic-chronicle-panel select"); await key("End", "End", 35); await key("Enter", "Enter", 13);
        await wait("!document.querySelector('.basic-date-fields').hidden", "explicit MD start date selected");
        await click(".basic-chronicle-panel select"); await key("Home", "Home", 36); await key("Enter", "Enter", 13);
        await call("Page.captureScreenshot", { format: "png" }).then(r => fs.writeFileSync(path.join(fixture, "basic-md.png"), Buffer.from(r.data, "base64")));
        await click(".alek-v2-modal-actions .primary");
        await wait("!!window.__basicMDPromise", "production MD Blob generated");
        const md = await evaluate("window.__basicMDPromise");
        if (!md.includes("BASIC Meggy conversation check") || !md.includes("BASIC character conversation check") || !md.includes("7 can kaybetti"))
            throw Error("MD omitted dialogue or manual resource history");
        if (!md.includes("adımını tamamladı") || !md.includes("adımını yeniden tamamlanması gerekenler arasına aldı"))
            throw Error("MD omitted a quest check/uncheck action");
        if (md.includes("[undefined")) throw Error("MD has an unnamed array identity");
        if (/```|<details>|Kayıt zamanı:|Önce:|Sonra:|containerKey|mvVoiceId|"schemaVersion"|identity accent|container section|24 Irk anlatıya katıldı/.test(md))
            throw Error("MD contains a technical ledger instead of narrative prose");
        fs.writeFileSync(path.join(fixture, "synthetic-story.md"), md);
        await wait("!document.querySelector('.basic-chronicle-panel')", "MD export completed");
        await key("Escape", "Escape", 27);
    } finally { await evaluate("HTMLAnchorElement.prototype.click=window.__basicAnchorClick"); }
}
async function paintBudget({ evaluate, call, fixture, hostPid }) {
    await call("Performance.enable");
    const sample = async enabled => {
        await evaluate(`document.documentElement.classList.toggle('basic-edition',${enabled});
            document.documentElement.classList.toggle('basic-inventory-active',${enabled});`);
        const a = await call("Performance.getMetrics");
        await evaluate("new Promise(r=>setTimeout(r,2000))");
        const gpu = await require("./private-gpu-sample.cjs")(hostPid);
        const b = await call("Performance.getMetrics");
        const metrics = Object.fromEntries(b.metrics.map(m => [m.name, m.value]));
        const start = Object.fromEntries(a.metrics.map(m => [m.name, m.value]));
        const animations = await evaluate(`document.getAnimations().filter(a=>a.playState==='running').map(a=>{
            const n=a.effect?.target,r=n?.getBoundingClientRect();return {name:a.animationName||'',tag:n?.className,
                area:r?Math.round(r.width*r.height):0};})`);
        return { gpu, taskMs: (metrics.TaskDuration - start.TaskDuration) * 1000,
            layoutMs: (metrics.LayoutDuration - start.LayoutDuration) * 1000,
            styleMs: (metrics.RecalcStyleDuration - start.RecalcStyleDuration) * 1000, runningAnimations: animations };
    };
    const comparison = { durationMs: 2000, withoutBudget: await sample(false), withBudget: await sample(true),
        note: "Same Core/WebView2 scene on a private desktop. CPU tasks and live CSS animations; these are not GPU utilization percentages." };
    fs.writeFileSync(path.join(fixture, "basic-render-budget.json"), JSON.stringify(comparison, null, 2));
}
async function watchVoice({ evaluate }) {
    await evaluate(`window.__basicVoiceCalls=[];window.__basicMediaPlay=HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play=function(){const entry={source:this.src,started:false};window.__basicVoiceCalls.push(entry);
        const result=window.__basicMediaPlay.call(this);result?.then(()=>entry.started=true,error=>entry.error=String(error));return result;};`);
}
async function verifyVoice({ evaluate, wait, fixture }) {
    await wait("window.__basicVoiceCalls.some(c=>/MV[0-9]+\\.mp3/.test(c.source)&&c.started)", "Meggy audio actually starts");
    await wait(`(async()=>{const s=window.__ALEK_LEGACY_BRIDGE__.getAdventureSession();const r=await window.__alekGameRead(s.folder,'story');
        return !!r.data?.messages?.some(m=>m.text?.includes('BASIC Meggy conversation check'));})()`, "Meggy dialogue persisted");
    const evidence = await evaluate(`(async()=>{const s=window.__ALEK_LEGACY_BRIDGE__.getAdventureSession();
        const data=(await window.__alekGameRead(s.folder,'story')).data;
        const message=data.messages.find(m=>m.text.includes('BASIC Meggy conversation check'));
        const catalogue=await (await fetch('https://alek-assets.local/Assets/mv-voice/mv-lines.json')).json();
        const voice=window.__basicVoiceCalls.find(c=>c.source.endsWith('/MV'+message.mvVoiceId+'.mp3'));
        return {id:message.mvVoiceId,subtitleMatches:message.text.endsWith(catalogue[message.mvVoiceId].text),voice};})()`);
    await evaluate("HTMLMediaElement.prototype.play=window.__basicMediaPlay");
    if (!evidence.subtitleMatches || !evidence.voice?.started) throw Error("Meggy subtitle/audio mismatch: " + JSON.stringify(evidence));
    fs.writeFileSync(path.join(fixture, "basic-voice.json"), JSON.stringify(evidence, null, 2));
}
module.exports = { shortcuts, advance, sheetLayout, quests, markdown, paintBudget, watchVoice, verifyVoice };
