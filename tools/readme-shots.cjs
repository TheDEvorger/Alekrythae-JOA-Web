"use strict";
// README görselleri: geçici bir masada, yalnız sentetik örnek verilerle gerçek tarayıcı ekran
// görüntüleri ve afiş üretir. Kullanıcı kayıtlarına dokunmaz; çıktı docs/images/ içindedir.
process.removeAllListeners("warning");
process.on("warning", (warning) => {
    if (warning.name !== "ExperimentalWarning") console.warn(warning);
});
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { loadConfig } = require("../server/config");
const { createServer } = require("../server/http/app");
const { launchBrowser } = require("./web-browser.cjs");
const S = require("./web-smoke-steps.cjs");

const root = path.resolve(__dirname, "..");
const out = path.join(root, "docs", "images");
const json = JSON.stringify;
const MASTER = { name: "Anlatıcı", password: "ornek-anlatici-1" };
const PLAYER = { name: "Deniz", password: "ornek-oyuncu-1" };

async function shot(browser, name, quality = 86) {
    await browser.delay(900);
    const { data } = await browser.cdp.call("Page.captureScreenshot", { format: "webp", quality });
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, `${name}.webp`), Buffer.from(data, "base64"));
    console.log(`· ${name}.webp`);
}

// Same path as S.enter, with pictures of the Blue Moon and the adventure choice on the way.
async function enterWithShots(browser) {
    const { wait, click, evaluate } = browser;
    await wait("window.__ALEK_ORCHESTRATOR__?.status.phase==='running'", "uygulama açıldı", 120000);
    await wait("!!document.querySelector('.alek-opening-moon')", "Mavi Ay");
    await browser.delay(2500);
    await shot(browser, "02-mavi-ay");
    await click(".alek-opening-moon");
    await wait(`(()=>{const n=document.querySelector('.adventure-card.active');if(!n)return false;const r=n.getBoundingClientRect(),
        hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!hit&&n.contains(hit)&&getComputedStyle(n).opacity==='1';})()`, "macera kartları");
    await browser.delay(3000);
    await shot(browser, "03-maceralar");
    await click(".adventure-card.active");
    await wait("!!document.querySelector('.adventure-start-time-modal')||!document.querySelector('.adventure-portal-shade')", "macera");
    if (await evaluate("!!document.querySelector('.adventure-start-time-modal')"))
        await evaluate("[...document.querySelectorAll('.adventure-start-time-modal button')].find(b=>b.textContent.trim()==='Mevcut Değerle Başla').click()");
    await wait("!document.querySelector('.adventure-start-time-modal,.adventure-portal-shade')", "maceraya girildi");
    await evaluate("window.__alekOpenInventoryDirect()");
    await wait("!!document.querySelector('.joa-inventory-page-shell')", "Mevcudat");
}

// Writes the identity fields of the open sheet, closes it and waits until the name is saved.
async function nameOpenSheet(browser, key, identity, story = {}) {
    await browser.wait("!!document.querySelector('#i_name')&&!document.querySelector('#i_name').disabled", "ad alanı", 15000);
    const fields = [["i_name", identity.name], ["i_sur", identity.surname || ""], ["i_title", identity.title || ""]];
    for (const [id, value] of fields) {
        const found = await browser.evaluate(`(()=>{const n=[...document.querySelectorAll('#${id}')].find(n=>n.offsetParent&&!n.disabled);
            if(!n)return false;n.focus();n.select();return true;})()`);
        if (!found) continue;
        if (value) await browser.cdp.call("Input.insertText", { text: value });
        else await browser.key("Delete", "Delete", 46);
        await browser.delay(250);
    }
    await browser.delay(600);
    await S.closeSheet(browser);
    const entity = `__alekLiveSyncPort.entities().find(r=>r.key===${json(key)})?.entity`;
    await browser.wait(`${entity}?.name===${json(identity.name)}`, `ad kaydedildi: ${identity.name}`, 15000);
    if (Object.keys(story).length) await browser.evaluate(S.update(key, story));
}

// K opens a character card, M a location card; neither opens its sheet by itself.
async function newCard(master, letter, type, identity, story) {
    const keys = `${S.bridge}.listJoAInventoryEntities().filter(x=>x.entityType===${json(type)}).map(x=>x.key)`;
    const known = await master.evaluate(keys);
    await master.key(letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0));
    await master.wait(`${keys}.length===${known.length + 1}`, `yeni ${type}`);
    const key = await master.evaluate(`${keys}.find(k=>!${json(known)}.includes(k))`);
    await master.delay(400);
    if (await master.evaluate("!!window.__alekHasHardBlockingWindow?.()")) await S.closeSheet(master);
    await openSheet(master, key);
    await nameOpenSheet(master, key, identity, story);
    return key;
}

async function openSheet(browser, key) {
    await browser.evaluate(`${S.bridge}.openJoAEntitySheet(${json(key)},{origin:'inventory'})`);
    await browser.wait("!!document.querySelector('.character-detail-open')", "kağıt açık", 15000);
}

async function tableShots(base) {
    const dataRoot = fs.mkdtempSync(path.join(os.tmpdir(), "joa-readme-shots-"));
    const server = createServer(loadConfig(["--data", dataRoot, "--port", "0"], {}));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const local = `http://127.0.0.1:${server.address().port}`;
    server.joa.setPublicUrl(base || local);
    const browsers = [];
    try {
        const master = await launchBrowser();
        const player = await launchBrowser();
        browsers.push(master, player);

        await master.cdp.call("Page.navigate", { url: `${local}/` });
        await master.wait("document.querySelector('[data-view=\"create\"]')?.hidden===false", "lobi");
        await master.delay(1500);
        await shot(master, "01-lobi");
        const invite = await S.createTable(master, local, MASTER);
        await enterWithShots(master);

        await newCard(master, "k", "character", { name: "Doran", surname: "Kervancı", title: "Kervan Ustası" },
            { storyRole: "Yolculara rehberlik eden yaşlı kervan ustası", storyUse: "Yol bilgisi verir" });
        const liva = await newCard(master, "k", "character", { name: "Liva", surname: "Sessiz", title: "Han Sahibi" },
            { storyRole: "Yol kenarındaki hanın sahibi", storyUse: "Söylentileri bilir" });
        await newCard(master, "m", "location", { name: "Yağmurlu Han" }, { description: "Kuzey yolunun son konaklama yeri" });

        await S.signIn(player, invite, PLAYER);
        await S.enter(player, "Oyuncu");
        await player.wait("!!document.querySelector('.joa-first-character')", "karakter kurma daveti", 15000);
        await player.click(".joa-first-character .joa-table-primary");
        await player.wait("JoaAccess.ownsAny()&&!!document.querySelector('.character-detail-open')", "kendi kağıdı", 20000);
        const pc = `character:${await player.evaluate("Object.keys(JoaAccess.owners()).find(id=>JoaAccess.owners()[id]===JoaAccess.me)")}`;
        await nameOpenSheet(player, pc, { name: "Arin", surname: "Vale", title: "Gezgin" },
            { storyRole: "Kayıp bir haritanın izini süren gezgin", storyUse: "Yol bulur, eski yazıları okur" });
        await master.wait(`__alekLiveSyncPort.entities().find(r=>r.key===${json(pc)})?.entity?.name==="Arin"`, "Anlatıcı oyuncunun karakterini görüyor", 15000);

        await master.evaluate("window.__alekOpenInventoryDirect?.()");
        await master.delay(1500);
        await shot(master, "04-mevcudat");
        await openSheet(player, pc);
        await player.delay(1500);
        await shot(player, "05-karakter-kagidi");
        await S.closeSheet(player);

        for (const browser of [master, player]) {
            await browser.evaluate("window.__alekOpenTavernHome()");
            await browser.wait("!!document.querySelector('.tavern-stage #tavernTextInput')", "Tavern");
        }
        await player.evaluate(`${S.bridge}.toggleJoAEntityTavern(${json(pc)})`);
        await master.evaluate(`${S.bridge}.toggleJoAEntityTavern(${json(liva)})`);
        await S.sayAsMeggy(master, "Yağmur hanın camlarını dövüyor. Kapı açılır, içeri bir yolcu girer.");
        await master.wait(S.logHas("Yağmur hanın"), "Meggy anlatısı", 15000);
        await S.sayAs(player, "Arin", "Bir oda ve sıcak bir çorba yeter.");
        await master.wait(S.logHas("sıcak bir çorba"), "oyuncunun sözü", 15000);
        await S.sayAs(master, "Liva", "Kuzey yolu mu? Önce şu çorbayı iç, yolcu.");
        await player.wait(S.logHas("Önce şu çorbayı"), "NPC sözü oyuncuda", 15000);
        await master.evaluate("document.getElementById('tavernTextInput').value=''");
        // Transient notices fade by themselves; the log starts at the narration.
        await master.wait("!document.getElementById('__alek_notice_container')?.children.length", "bildirimler kapandı", 20000).catch(() => {});
        await master.evaluate("(()=>{const l=document.querySelector('.tavern-log');if(l)l.scrollTop=0;})()");
        await shot(master, "06-tavern");

        await player.evaluate("JoaLive.sendChat('Herkese merhaba! Arin hazır.')");
        await master.wait(S.chatHas("Arin hazır"), "masa sohbeti", 10000);
        await master.evaluate("JoaLive.sendChat('/zar 2d6+1')");
        await player.wait(S.chatHas("2d6"), "zar", 10000);
        await master.evaluate("JoaTablePanel.open()");
        await master.wait("document.querySelector('.joa-table-roster')?.textContent.includes('Arin')", "oyuncu listesi", 8000);
        await shot(master, "07-masa-paneli");
    } finally {
        for (const browser of browsers) await browser.close().catch(() => {});
        server.joa.hub.close();
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(dataRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
}

// The banner is plain HTML drawn once by the same headless browser (no external fonts or files).
async function banner() {
    const file = (relative) => pathToFileURL(path.join(root, relative)).href;
    const html = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;width:1280px;height:420px;overflow:hidden;background:#04060d}
.b{position:relative;width:100%;height:100%;font-family:Georgia,'Times New Roman',serif;color:#e8eefc;
 background:radial-gradient(ellipse at 22% 50%,rgba(56,120,255,.35),transparent 55%),
 radial-gradient(ellipse at 80% 20%,rgba(150,90,255,.22),transparent 50%),linear-gradient(160deg,#060b1a,#0b1633 55%,#05070f)}
.s{position:absolute;inset:0;background-image:radial-gradient(1px 1px at 12% 18%,#fff,transparent),radial-gradient(1px 1px at 33% 72%,#cfe0ff,transparent),
 radial-gradient(1.5px 1.5px at 58% 28%,#fff,transparent),radial-gradient(1px 1px at 71% 84%,#dfe8ff,transparent),
 radial-gradient(1px 1px at 88% 41%,#fff,transparent),radial-gradient(1.5px 1.5px at 94% 12%,#bcd2ff,transparent),
 radial-gradient(1px 1px at 46% 9%,#fff,transparent),radial-gradient(1px 1px at 6% 88%,#cfe0ff,transparent)}
.m{position:absolute;left:70px;top:50%;width:300px;transform:translateY(-50%)}
.t{position:absolute;left:400px;right:40px;top:70px;text-align:center}
.t img{width:100%;max-width:800px}
.sub{margin-top:6px;font-size:23px;letter-spacing:.24em;white-space:nowrap;text-transform:uppercase;color:#bcd0ff}
.tag{margin-top:22px;font-size:20px;letter-spacing:.08em;color:#8fa6d8}
.line{margin:18px auto 0;width:62%;height:1px;background:linear-gradient(90deg,transparent,#6f8fe0,transparent)}
</style><div class="b"><div class="s"></div><img class="m" src="${file("web/blue-moon.webp")}">
<div class="t"><img src="${file("Assets/alekrythae_title.png")}"><div class="sub">Meggy's JOA · Journey of Adventure</div>
<div class="line"></div><div class="tag">Tarayıcıda çok oyunculu masa · Mevcudat · Karakter Kağıtları · Tavern</div></div></div>`;
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "joa-banner-"));
    const page = path.join(temp, "banner.html");
    fs.writeFileSync(page, html);
    const browser = await launchBrowser({ width: 1280, height: 420 });
    try {
        await browser.cdp.call("Page.navigate", { url: pathToFileURL(page).href });
        await browser.wait("[...document.images].every(i=>i.complete&&i.naturalWidth>0)", "afiş görselleri");
        await shot(browser, "banner", 92);
    } finally {
        await browser.close().catch(() => {});
        fs.rmSync(temp, { recursive: true, force: true });
    }
}

async function main() {
    const only = process.argv.includes("--banner") ? "banner" : process.argv.includes("--table") ? "table" : "";
    if (only !== "table") await banner();
    if (only !== "banner") await tableShots("");
    console.log("README SHOTS OK");
}

main().catch((error) => {
    console.error(`README SHOTS FAILED\n${error?.stack || error}`);
    process.exitCode = 1;
});
