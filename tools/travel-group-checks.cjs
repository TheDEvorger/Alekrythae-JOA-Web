"use strict";
// Real WebView2, trusted input: Ctrl + click two characters, G gathers them into one new travel group; Delete disbands it.
const fs = require("node:fs"), path = require("node:path");
module.exports = async function verify({ evaluate, call, key, wait, fixture }) {
    await evaluate("window.__alekOpenJoAInventoryPage()");
    await wait("!!document.querySelector('.joa-inventory-page-shell .joa-tree-row')&&!window.__alekHasHardBlockingWindow?.()", "Mevcudat rows");
    if (!await evaluate("document.querySelector('.basic-key-hints').textContent.includes('G: seyahat grubu')")) throw Error("G hint missing");
    const list = "window.__ALEK_LEGACY_BRIDGE__.listJoAInventoryEntities()";
    const pick = `(()=>{const by=new Map(${list}.map(x=>[String(x.key),x]));
        return [...document.querySelectorAll('.joa-tree-row[data-key]')].map(r=>r.dataset.key)
            .filter(k=>by.get(k)?.entityType==='character'&&String(by.get(k).parentKey||'root')==='root').slice(0,2);})()`;
    // A new card is drawn once its save completes (seconds in a long synthetic history), so wait for its row.
    if ((await evaluate(pick)).length < 2) {
        await key("k", "KeyK", 75);
        await wait(`${pick}.length>=2`, "K adds a second root character row");
    }
    const team = await evaluate(pick);
    if (team.length !== 2) throw Error("Two root characters required: " + JSON.stringify(team));
    const groupsBefore = await evaluate(`${list}.filter(x=>x.isTravelGroup).length`);
    const ctrlClick = async selector => {
        const point = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
            return {x:r.left+Math.min(40,r.width/2),y:r.top+r.height/2};})()`);
        for (const type of ["mousePressed", "mouseReleased"])
            await call("Input.dispatchMouseEvent", { type, ...point, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1, modifiers: 2 });
    };
    for (const cardKey of team) await ctrlClick(`.joa-tree-row[data-key="${cardKey}"]`);
    await wait(`document.querySelectorAll('.joa-tree-row.selected,.joa-tree-row[aria-selected="true"]').length>=2||
        ${JSON.stringify(team)}.every(k=>document.querySelector('.joa-tree-row[data-key="'+k+'"]')?.className.includes('select'))`, "two cards selected");
    await key("g", "KeyG", 71);
    await wait(`${list}.filter(x=>x.isTravelGroup).length===${groupsBefore + 1}`, "G created a travel group");
    // The group row appears at once; the members follow one save at a time.
    await wait(`(()=>{const g=${list}.filter(x=>x.isTravelGroup).at(-1);return !!document.querySelector('.joa-tree-row[data-key="'+g.key+'"]');})()`, "group row shown");
    await wait(`(()=>{const all=${list},g=all.filter(x=>x.isTravelGroup).at(-1);return / - 2 Kişi$/.test(g.name)&&
        ${JSON.stringify(team)}.every(k=>String(all.find(x=>String(x.key)===k)?.parentKey)===String(g.key)&&!!document.querySelector('.joa-tree-row[data-key="'+k+'"]'))&&
        !document.querySelector('.joa-tree-row.selected');})()`, "team gathered into the group");
    const result = await evaluate(`(()=>{const all=${list},group=all.filter(x=>x.isTravelGroup).at(-1);
        const members=all.filter(x=>String(x.parentKey)===String(group.key)).map(x=>String(x.key));
        return {key:group.key,name:group.name,parent:group.parentKey,members,
            rowVisible:!!document.querySelector('.joa-tree-row[data-key="'+group.key+'"]'),
            membersVisible:members.every(k=>!!document.querySelector('.joa-tree-row[data-key="'+k+'"]'))};})()`);
    if (JSON.stringify([...result.members].sort()) !== JSON.stringify([...team].sort()) || !/ - 2 Kişi$/.test(result.name) ||
        result.parent !== "root" || !result.rowVisible || !result.membersVisible) throw Error("Team was not gathered: " + JSON.stringify(result));
    await call("Page.captureScreenshot", { format: "png" }).then(r => fs.writeFileSync(path.join(fixture, "basic-travel-group.png"), Buffer.from(r.data, "base64")));
    // The existing Delete path disbands the group and returns its members to where the group was.
    await ctrlClick(`.joa-tree-row[data-key="${result.key}"]`);
    await key("Delete", "Delete", 46);
    await wait("!!document.querySelector('.joa-rune-confirm [data-yes]')", "disband confirmation");
    await evaluate("document.querySelector('.joa-rune-confirm [data-yes]').click()");
    await wait(`!${list}.some(x=>String(x.key)===${JSON.stringify(result.key)})&&
        ${JSON.stringify(team)}.every(k=>String(${list}.find(x=>String(x.key)===k)?.parentKey||'root')==='root')`, "group disbanded, team back at root");
    const report = { team, group: result, disbanded: true };
    fs.writeFileSync(path.join(fixture, "basic-travel-group.json"), JSON.stringify(report, null, 2));
    console.log("TRAVEL GROUP " + JSON.stringify(report));
};
