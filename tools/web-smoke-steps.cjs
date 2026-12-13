"use strict";
// Shared steps for the web table acceptance: lobby, sign-in, entering an adventure and small
// page probes. Synthetic data only.
const bridge = "window.__ALEK_LEGACY_BRIDGE__";
const json = JSON.stringify;

const fill = (form, values) =>
    `(()=>{const f=document.querySelector(${json(form)});const v=${json(values)};` +
    "for(const k in v)f.querySelector(`[name=\"${k}\"]`).value=v[k];f.requestSubmit();})()";

// The master creates the table in the lobby and gets the invite link to share.
async function createTable(browser, base, master) {
    await browser.cdp.call("Page.navigate", { url: `${base}/` });
    await browser.wait("document.querySelector('[data-view=\"create\"]')?.hidden===false", "lobi: masa kurma formu");
    await browser.evaluate(fill("[data-create-form]", { name: "Duman Masası", masterName: master.name, masterPassword: master.password }));
    await browser.wait("document.querySelector('[data-created]')?.hidden===false", "lobi: masa kuruldu");
    const invite = await browser.evaluate("document.querySelector('[data-invite]').value");
    await browser.click("[data-enter]");
    return invite;
}

// Opens the invite link and signs in (a new name opens an account). Returns the error text, if any.
async function signIn(browser, invite, account, { expectError = false } = {}) {
    await browser.cdp.call("Page.navigate", { url: invite });
    await browser.wait("document.querySelector('[data-view=\"join\"]')?.hidden===false", "lobi: giriş sayfası");
    if (await browser.evaluate("location.search.includes('davet=')")) throw Error("Davet sırrı adres çubuğunda kaldı");
    await browser.evaluate(fill("[data-join-form]", { name: account.name, password: account.password }));
    if (expectError) {
        await browser.wait("!!document.querySelector('[data-error]')?.textContent", "lobi: giriş hatası");
        return browser.evaluate("document.querySelector('[data-error]').textContent");
    }
    await browser.wait("location.pathname.startsWith('/t/')", "lobi: masaya yönlendirildi");
    return "";
}

async function enter(browser, label) {
    const { wait, click, evaluate } = browser;
    await wait("window.__ALEK_ORCHESTRATOR__?.status.phase==='running'", `${label}: uygulama açıldı`, 120000);
    await wait("!!document.querySelector('.alek-opening-moon')", `${label}: Mavi Ay`);
    await click(".alek-opening-moon");
    await click(".adventure-card.active");
    await wait("!!document.querySelector('.adventure-start-time-modal')||!document.querySelector('.adventure-portal-shade')", `${label}: macera`);
    if (await evaluate("!!document.querySelector('.adventure-start-time-modal')"))
        await evaluate("[...document.querySelectorAll('.adventure-start-time-modal button')].find(b=>b.textContent.trim()==='Mevcut Değerle Başla').click()");
    await wait("!document.querySelector('.adventure-start-time-modal,.adventure-portal-shade')", `${label}: maceraya girildi`);
    await evaluate("window.__alekOpenInventoryDirect()");
    await wait("!!document.querySelector('.joa-inventory-page-shell')", `${label}: Mevcudat`);
}

async function closeSheet(browser) {
    await browser.delay(300);
    await browser.key("Escape", "Escape", 27);
    await browser.wait("!window.__alekHasHardBlockingWindow?.()&&!!document.querySelector('.joa-inventory-page-shell')", "kağıt kapandı");
}

const detail = (key, field) => `${bridge}.getJoAEntityDetail(${json(key)})?.${field}`;
const update = (key, patch) => `${bridge}.updateJoAEntity(${json(key)},${json(patch)})`;
// The same edit with the browser-side permission check switched off: only the server decides.
const forceUpdate = (key, patch) =>
    `(async()=>{const a=window.__alekTableAccess;window.__alekTableAccess=undefined;try{return await ${update(key, patch)};}finally{window.__alekTableAccess=a;}})()`;
const characterKeys = `${bridge}.listJoAInventoryEntities().filter(x=>x.entityType==='character').map(x=>x.key)`;
const logHas = (text) => `[...document.querySelectorAll('.tavern-log .story-bubble')].some(n=>n.textContent.includes(${json(text)}))`;
const chatHas = (text) => `[...document.querySelectorAll('.joa-chat-line')].some(n=>n.textContent.includes(${json(text)}))`;
const noticeHas = (text) => `document.body.innerText.includes(${json(text)})`;
// Keeps a timeline of notices, refusals and write results for the failure report.
const recordNotices = `(()=>{const log=window.__joaNotices=[],t0=Date.now(),at=()=>Date.now()-t0,show=window.Notice;
window.Notice=function(text,ms){log.push([at(),'notice',String(text).slice(0,60)]);return show?.call(this,text,ms);};
for(const name of ['joa:changes-refused','joa:documents-merged'])addEventListener(name,(e)=>log.push([at(),name,JSON.stringify(e.detail?.keys||[])]));})()`;

async function type(browser, text) {
    await browser.evaluate(`(()=>{const c=document.getElementById('tavernTextInput');c.value=${json(text)};})()`);
}
async function sayAsMeggy(browser, text) {
    await type(browser, text);
    await browser.click(".meggy-orb");
}
async function sayAs(browser, name, text) {
    await type(browser, text);
    await browser.wait(`[...document.querySelectorAll('.speaker-chip')].some(n=>n.textContent.includes(${json(name)}))`, `${name} sahnede`, 15000);
    await browser.evaluate(`[...document.querySelectorAll('.speaker-chip')].find(n=>n.textContent.includes(${json(name)})).click()`);
}

// ---- An open sheet no longer holds the table back (3 Aralık): changes arrive while it is open.
const sheetKey = "__alekLiveSyncPort.sheet()?.key";
const markSheet = "(()=>{const n=__alekLiveSyncPort.sheet()?.host?.firstElementChild;if(n)n.dataset.smoke='1';return !!n;})()";
const sheetRedrawn = "__alekLiveSyncPort.sheet()?.host?.firstElementChild?.dataset.smoke!=='1'";
const sheetBound = "(()=>{const s=__alekLiveSyncPort.sheet();return !!s&&__alekLiveSyncPort.entities().find(r=>r.key===s.key)?.entity===s.entity;})()";
const placeOf = (key) => `__alekLiveSyncPort.entities().find(r=>r.key===${json(key)})?.entity?.containerKey`;
const damage = "document.querySelector('#activeAvatar .aia-damage')";

async function openSheet(browser, key) {
    await browser.evaluate(`${bridge}.openJoAEntitySheet(${json(key)},{origin:'inventory'})`);
    await browser.wait(`${sheetKey}===${json(key)}`, `kağıt açık: ${key}`, 15000);
    await browser.delay(400);
    await browser.evaluate(markSheet);
}

// The master opens a new card with K and closes its sheet; give() hands it into a character.
async function newCard(master) {
    const known = await master.evaluate(characterKeys);
    await master.key("k", "KeyK", 75);
    await master.wait(`${characterKeys}.length===${known.length + 1}`, "verilecek kart");
    const card = await master.evaluate(`${characterKeys}.find(k=>!${json(known)}.includes(k))`);
    await closeSheet(master);
    return card;
}
const give = (master, card, to) => master.evaluate(`${bridge}.moveJoAEntity(${json(card)},${json(to)})`);

async function sheetLive(master, player, { npc, pc }) {
    const timings = {};
    await openSheet(player, npc);
    let started = Date.now();
    await master.evaluate(update(npc, { storyRole: "Canlı rol" }));
    const shownRole = "document.querySelector('#alekLegacyMainPanel #i_story_role')?.value";
    await player.wait(`${detail(npc, "storyRole")}==="Canlı rol"&&${shownRole}==="Canlı rol"&&${sheetRedrawn}&&${sheetBound}`, "açık NPC kağıdı ekranda güncellendi", 15000);
    timings.readOnlySheetMs = Date.now() - started;
    await player.evaluate(markSheet);
    await player.delay(2500);
    if (await player.evaluate(sheetRedrawn)) throw Error("Salt okunur kağıt kendiliğinden yeniden çizilip duruyor");
    await closeSheet(player);

    await openSheet(player, pc);
    await master.evaluate(update(npc, { storyRole: "Başka rol" }));
    await player.wait(`${detail(npc, "storyRole")}==="Başka rol"`, "kağıt açıkken ilgisiz değişiklik", 15000);
    if ((await player.evaluate(sheetRedrawn)) || !(await player.evaluate(sheetBound))) throw Error("İlgisiz değişiklik açık kağıdı bozdu");

    const card = await newCard(master);
    started = Date.now();
    if (!(await give(master, card, pc))) throw Error("Anlatıcı kartı veremedi");
    await player.wait(`${placeOf(card)}===${json(pc)}&&${sheetRedrawn}&&${sheetBound}`, "açık kağıda kart geldi", 15000);
    timings.cardIntoOpenSheetMs = Date.now() - started;

    // Someone typing (here in the vitals) holds the update until a pause; then the sheet is drawn
    // again with the focus, caret and the not yet applied value where they were.
    const second = await newCard(master);
    await player.evaluate(markSheet);
    await player.evaluate(`(()=>{const d=${damage};d.focus();return true;})()`);
    const typeOne = () => player.cdp.call("Input.insertText", { text: "1" }).then(() => player.delay(220));
    await typeOne();
    await give(master, second, pc);
    for (let i = 0; i < 8; i++) await typeOne();
    if (await player.evaluate(`${placeOf(second)}===${json(pc)}`)) throw Error("Yazı yazılırken kağıt güncellendi");
    await player.wait(`${placeOf(second)}===${json(pc)}&&${sheetRedrawn}&&document.activeElement===${damage}&&${damage}.value==="111111111"`,
        "yazı bitince kağıt yeniden çizildi; odak ve yazılan değer yerinde", 15000);
    await player.evaluate(`(()=>{const d=${damage};d.value="";d.blur();})()`);

    await master.evaluate(`${bridge}.openJoAEntitySheet(${json(npc)},{origin:'inventory'})`);
    await master.wait(`${sheetKey}===${json(npc)}`, "Anlatıcıda NPC kağıdı", 15000);
    await player.evaluate(update(pc, { storyRole: "Kağıttan yazdım" }));
    await master.wait(`${detail(pc, "storyRole")}==="Kağıttan yazdım"&&${sheetBound}`, "Anlatıcının kağıdı açıkken oyuncu değişikliği", 15000);
    await master.evaluate(update(npc, { storyRole: "Kağıt açıkken" }));
    await player.wait(`${detail(npc, "storyRole")}==="Kağıt açıkken"`, "açık kağıttan yapılan düzenleme kaydedildi", 15000);
    for (const browser of [master, player]) await closeSheet(browser);
    return timings;
}

// The host closing the table and opening it again on the same address: every socket is cut,
// as when the host process ends, then the same port listens again. Call right after listen.
function hostSwitch(server) {
    const port = server.address().port;
    const sockets = new Set();
    server.on("connection", (socket) => (sockets.add(socket), socket.on("close", () => sockets.delete(socket))));
    const down = () =>
        new Promise((resolve) => {
            server.joa.hub.close();
            server.close(resolve);
            for (const socket of sockets) socket.destroy();
        });
    const up = () => new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
    return { down, up };
}
// The lock notice is shown and is what a click in the middle of the page would hit.
const lockShown = (mode) =>
    `JoaConnectionLock.mode()===${json(mode)}&&(()=>{const o=document.querySelector('.joa-offline'),` +
    "hit=document.elementFromPoint(innerWidth/2,innerHeight/2);return !!o&&!o.hidden&&o.contains(hit);})()";
// Errors a closed host or an ended session necessarily causes in the browser.
const OUTAGE = /ERR_CONNECTION|ERR_EMPTY_RESPONSE|Failed to fetch|WebSocket|köprü işlemi|401|Unauthorized|status of 5\d\d|http_5\d\d/i;
function takeOutageErrors(browser, from) {
    const added = browser.problems.splice(from);
    browser.problems.push(...added.filter((problem) => !OUTAGE.test(problem)));
    return added.length;
}

// Opens a real Cloudflare quick tunnel with the same code "Masayı Aç" uses and waits until the
// public address answers. The tunnel only lives for this run and reaches synthetic data.
async function openTunnel(productRoot, port) {
    const tunnel = require("../server/host/tunnel");
    const exe = tunnel.find(productRoot);
    if (!exe) throw Error("cloudflared bulunamadı (.tools/cloudflared.exe veya PATH).");
    let stop = () => {};
    const url = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => (stop(), reject(Error("Tünel 90 sn içinde adres vermedi"))), 90000);
        stop = tunnel.open({
            exe, port, log: (line) => console.log(`  [tünel] ${line}`),
            onUrl: (address) => (clearTimeout(timer), resolve(address)),
            onLost: () => console.log("  [tünel] bağlantı düştü"),
        });
    });
    for (let tries = 0; ; tries++) {
        const reply = await fetch(`${url}/api/server`).catch(() => null);
        if (reply?.ok) return { url, stop, server: await reply.json() };
        if (tries >= 45) {
            stop();
            throw Error(`Tünel adresi yanıt vermedi: ${url}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 2000));
    }
}

module.exports = {
    bridge, createTable, signIn, enter, closeSheet, detail, update, forceUpdate, characterKeys,
    logHas, chatHas, noticeHas, recordNotices, sayAsMeggy, sayAs, openTunnel, hostSwitch, lockShown, takeOutageErrors, sheetLive,
};
