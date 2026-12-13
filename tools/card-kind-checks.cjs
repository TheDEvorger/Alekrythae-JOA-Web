"use strict";
// Real WebView2, trusted keys: M creates a Mekân card, C a Taşıt card; the Mekân opens its sheet and Esc returns.
const fs = require("node:fs"), path = require("node:path");
module.exports = async function verify({ evaluate, click, call, key, wait, fixture }) {
    await evaluate("window.__alekOpenJoAInventoryPage()");
    await wait("!!document.querySelector('.joa-inventory-page-shell .joa-tree-row')&&!window.__alekHasHardBlockingWindow?.()", "Mevcudat rows");
    if (!await evaluate("document.querySelector('.basic-key-hints').textContent.includes('M: mekân · C: taşıt')")) throw Error("M/C hint missing");
    const list = "window.__ALEK_LEGACY_BRIDGE__.listJoAInventoryEntities()";
    const created = {};
    for (const [letter, code, virtual, type, label] of [["m", "KeyM", 77, "location", "Mekân"], ["c", "KeyC", 67, "vehicle", "Taşıt"]]) {
        const before = await evaluate(`${list}.filter(x=>x.entityType==='${type}').map(x=>String(x.key))`);
        await key(letter, code, virtual);
        // A new card is drawn once its save completes, so wait for its row and label.
        await wait(`${list}.some(x=>x.entityType==='${type}'&&!${JSON.stringify(before)}.includes(String(x.key))&&
            document.querySelector('.joa-tree-row[data-key="'+x.key+'"]')?.textContent.includes('${label}'))`, `${label} card shown`);
        created[type] = await evaluate(`(()=>{const x=${list}.find(x=>x.entityType==='${type}'&&!${JSON.stringify(before)}.includes(String(x.key)));
            return {key:x.key,name:x.name,subtitle:x.subtitle,parent:x.parentKey,container:x.isContainer};})()`);
        if (created[type].parent !== "root" || created[type].container !== true || created[type].subtitle !== label)
            throw Error(`${label} card is not a root container: ` + JSON.stringify(created[type]));
    }
    await call("Page.captureScreenshot", { format: "png" }).then(r => fs.writeFileSync(path.join(fixture, "basic-card-kinds.png"), Buffer.from(r.data, "base64")));
    // The Mekân card's own sheet opens and closes like a character's.
    await click(`.joa-tree-row[data-key="${created.location.key}"] .joa-tree-copy`);
    await wait("!!document.querySelector('#alekLegacyMainPanel.character-detail-open')", "Mekân sheet");
    await key("Escape", "Escape", 27);
    await wait("!!document.querySelector('.joa-inventory-page-shell')&&!document.querySelector('#alekLegacyMainPanel.character-detail-open')", "back from Mekân sheet");
    const errors = await evaluate("window.__basicErrors");
    if (errors.length) throw Error("Runtime errors: " + JSON.stringify(errors));
    fs.writeFileSync(path.join(fixture, "basic-card-kinds.json"), JSON.stringify(created, null, 2));
    console.log("CARD KINDS " + JSON.stringify(created));
};
