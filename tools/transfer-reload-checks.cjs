"use strict";
// Real Core/WebView2: Mevcudat > İçeri aktar must end with Core rebuilding the document through alek.load. Core opens the
// entry with NavigateToString (about:blank), so location.reload() would leave an empty black window without the bridge.
// The native file picker cannot be driven here; a bridge-level copy produces the same state as Core data.import:
// a fresh folder, a new registry row and that adventure active, followed by reloadRequired.
const fs = require("node:fs"), path = require("node:path");
const NAME = "İçe Aktarım Kopyası", FOLDER = "Ice Aktarim Kopyasi - 2026-11-22 00.08", ID = "adventure_import_reload_check";
const IMPORT = `window.__alekDataImport=async()=>{
    const registry=(await window.__alekRegistryRead()).data,source=registry.adventures.find(a=>a.id===registry.activeId);
    const ensured=await window.__alekGameEnsure(${JSON.stringify(FOLDER)},'alekrytha');if(!ensured.ok)return ensured;
    const keys=['story','characters','locations','groups','mounts','forgotten','special','chronicle'];
    const index=await window.__alekGameRead(source.folder,'chronicle');
    for(let page=1;page<=Number(index.data?.pages||0);page++)keys.push('chronicle_'+String(page).padStart(8,'0'));
    for(const key of keys){const doc=await window.__alekGameRead(source.folder,key);if(!doc.ok)return doc;
        if(doc.exists){const written=await window.__alekGameWrite(${JSON.stringify(FOLDER)},key,doc.data);if(!written.ok)return written;}}
    registry.adventures.push({...source,id:${JSON.stringify(ID)},name:${JSON.stringify(NAME)},folder:${JSON.stringify(FOLDER)},cover:''});
    registry.activeId=${JSON.stringify(ID)};const saved=await window.__alekRegistryWrite(registry);if(!saved.ok)return saved;
    window.__basicImportOldDocument=true;return {ok:true,cancelled:false,reloadRequired:true,importedAdventures:1};};true`;
const STATE = `(async()=>{const r=await window.__alekRegistryRead();return {active:r.data?.activeId,href:location.href,
    nodes:document.querySelectorAll('*').length,lock:window.__ALEK_DATA_TRANSFER_LOCK__===true,errors:(window.__basicErrors||[]).slice(),
    characters:window.__ALEK_LEGACY_BRIDGE__.listJoAInventoryEntities().filter(x=>x.entityType==='character').map(x=>x.name).sort()};})()`;
module.exports = async function transferReload({ evaluate, wait, click, call, fixture }) {
    const settle = async (expression, label) => {
        for (const until = Date.now() + 90000; Date.now() < until;) {
            try { if (await evaluate(expression)) return; } catch (_) { /* the old document is being replaced */ }
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        throw Error("Timed out: " + label);
    };
    const shot = name => call("Page.captureScreenshot", { format: "png" })
        .then(r => fs.writeFileSync(path.join(fixture, name), Buffer.from(r.data, "base64")));
    await evaluate("window.__alekOpenInventoryDirect()");
    await wait("!!document.querySelector('.joa-inventory-page-shell')", "Mevcudat before import");
    const before = await evaluate(STATE);
    await evaluate(IMPORT);
    await click('[data-basic="import"]');
    await wait("!!document.querySelector('.data-vault-import-sheet')", "import dialog");
    await evaluate("[...document.querySelectorAll('.alek-v2-modal-actions button.primary')].pop().click()");
    await settle("window.__basicImportOldDocument!==true&&window.__ALEK_ORCHESTRATOR__?.status.phase==='running'", "Core rebuilt the app");
    await settle("!!document.querySelector('.alek-opening-moon')", "opening moon after import");
    await shot("basic-import-reopen.png");
    await click(".alek-opening-moon");
    await wait("!!document.querySelector('.adventure-card.active')", "adventure cards after import");
    const card = await evaluate("document.querySelector('.adventure-card.active')?.textContent.replace(/\\s+/g,' ').trim()||''");
    await click(".adventure-card.active");
    await wait("!document.querySelector('.adventure-portal-shade')||!!document.querySelector('.adventure-start-time-modal')", "entering import");
    await evaluate("[...document.querySelectorAll('.adventure-start-time-modal button')].find(b=>b.textContent.trim()==='Mevcut Değerle Başla')?.click();true");
    await wait("!document.querySelector('.adventure-start-time-modal,.adventure-portal-shade')", "imported adventure entered");
    await evaluate("window.__alekOpenInventoryDirect()");
    await wait("!!document.querySelector('.joa-inventory-page-shell')", "Mevcudat after import");
    const after = await evaluate(STATE);
    await shot("basic-import-mevcudat.png");
    fs.writeFileSync(path.join(fixture, "basic-import-reload.json"), JSON.stringify({ before, card, after }, null, 2));
    if (after.active !== ID || !card.includes(NAME) || after.lock || after.errors.length || after.nodes < 50 ||
        JSON.stringify(after.characters) !== JSON.stringify(before.characters))
        throw Error("Import must reopen the app on the imported adventure: " + JSON.stringify({ before, card, after }));
};
