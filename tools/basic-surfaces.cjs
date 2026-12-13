"use strict";
// Navigation from the opening moon to one BASIC surface of the private native host (synthetic data).
async function toSurface(host, surface) {
    const { evaluate, wait, click, key } = host;
    await wait("window.__ALEK_ORCHESTRATOR__?.status.phase==='running'", "startup");
    await wait("!!document.querySelector('.alek-opening-moon')", "opening moon");
    if (surface === "opening") return host.delay(5000);
    await click(".alek-opening-moon");
    await click(".adventure-card.active");
    await wait("!!document.querySelector('.adventure-start-time-modal')", "start date");
    await evaluate("[...document.querySelectorAll('.adventure-start-time-modal button')].find(b=>b.textContent.trim()==='Mevcut Değerle Başla').click()");
    await wait("!document.querySelector('.adventure-start-time-modal,.adventure-portal-shade')", "adventure entered");
    await evaluate("window.__alekOpenInventoryDirect()");
    await wait("!!document.querySelector('.joa-inventory-page-shell')", "Mevcudat");
    if (surface === "farewell") {
        await key("F1", "F1", 112); await wait("!!document.querySelector('.alek-cosmic-farewell')", "farewell"); return host.delay(3000);
    }
    if (surface === "tavern") { await click(".basic-tavern"); await wait("!!document.querySelector('.tavern-stage')", "Tavern"); return host.delay(3000); }
    await key("k", "KeyK", 75);
    await wait("window.__ALEK_LEGACY_BRIDGE__.listJoAInventoryEntities().some(x=>x.entityType==='character')", "K creates character");
    await evaluate("window.__xKey=window.__ALEK_LEGACY_BRIDGE__.listJoAInventoryEntities().find(x=>x.entityType==='character').key");
    await host.delay(300); await key("Escape", "Escape", 27);
    await wait("!window.__alekHasHardBlockingWindow?.()&&!!document.querySelector('.joa-inventory-page-shell')", "card workspace");
    await evaluate("setTimeout(()=>window.__ALEK_LEGACY_BRIDGE__.openJoAEntitySheet(window.__xKey,{origin:'inventory'}),0)");
    await wait("!!document.querySelector('.character-detail-panel .tabBtn')", "sheet");
    await host.delay(1500); await click('.tabBtn[data-tab="sheet"]');
    if (surface === "sheet") return host.delay(2000);
    await click(".character-stat-circle-button");
    await wait("!!document.querySelector('.alek-stat-modal-overlay .taxonomy-energy-canvas')", "stat wheel");
    return host.delay(2500);
}
module.exports = { toSurface };
