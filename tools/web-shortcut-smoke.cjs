"use strict";
// Every entry of the "Kısayollar" list, pressed for real (keyboard and mouse over CDP) at a web
// table: first as the master, then as a player. Synthetic temporary data, headless browsers.
process.removeAllListeners("warning");
process.on("warning", (warning) => warning.name !== "ExperimentalWarning" && console.warn(warning));
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadConfig } = require("../server/config");
const { createServer } = require("../server/http/app");
const { launchBrowser, delay } = require("./web-browser.cjs");
const S = require("./web-smoke-steps.cjs");

const out = path.join(__dirname, "..", "artifacts", "web-shortcuts");
const json = JSON.stringify;
const { ALT, CTRL, row, has, blocked, sheet, guide, farewell, confirmBox, panelOpen, palette, notices, refusals, watchKeys, hands } = require("./web-shortcut-hands.cjs");
const results = [];

async function check(who, name, task) {
    let failure = "";
    try {
        if ((await task()) !== true) failure = "beklenen olmadı";
    } catch (error) {
        failure = String(error.message).slice(0, 220);
    }
    results.push({ who, name, failure });
    console.log(`${failure ? "✗" : "·"} ${who}: ${name}${failure ? ` — ${failure}` : ""}`);
    if (failure) await check.browser?.screenshot(path.join(out, `failure-${results.length}.png`));
}

async function masterKeys(h) {
    const { press, until, evaluate, at, click, drag, added, home } = h;
    const it = (name, task) => check("Anlatıcı", name, task);
    const made = {};
    for (const [key, type] of [["k", "character"], ["m", "location"], ["c", "vehicle"], ["g", "travel-group"]]) {
        await it(`${key.toUpperCase()} → ${type}`, async () => (made[key] = await added(key))?.type === type);
        await home();
    }
    const hero = made.k.key, place = made.m.key, ship = made.c.key;
    // Focus somewhere else on purpose: pressing the card then moves the focus.
    await it("Sürükle: kart mekânın içine girer (odak başka yerdeyken)", async () => {
        await evaluate("document.querySelector('.basic-home').focus()");
        await drag(await at(row(hero)), await at(row(place)));
        return until(`${h.parentOf(hero)}===${json(place)}`);
    });
    await it("Sağ tık: alt küme kapanır ve açılır", async () => {
        const shown = has(row(hero));
        const start = await evaluate(shown);
        await click(await at(row(place)), "right");
        if (!(await until(`(${shown})===${!start}`))) return false;
        await click(await at(row(place)), "right");
        return until(`(${shown})===${start}`);
    });
    await it("Sürükle: kart boşluğa bırakılınca köke döner", async () => {
        if (!(await evaluate(has(row(hero))))) await click(await at(row(place)), "right");
        await drag(await at(row(hero)), { x: 1250, y: 700 });
        return until(`${h.parentOf(hero)}==='root'`);
    });
    await it("Sürükle: kart sıralanır", async () => {
        const first = () => evaluate("document.querySelector('.joa-tree-row:not(.party)').dataset.key");
        const top = await first();
        const moving = [hero, place, ship].find((key) => key !== top);
        await drag(await at(row(moving)), await at(row(top), 0.1));
        return until(`document.querySelector('.joa-tree-row:not(.party)').dataset.key===${json(moving)}`);
    });
    await it("Orta tuş: Mevcudat içinde gezinir", async () => {
        const place0 = "document.querySelector('.joa-inventory-tree-track').style.transform";
        const before = await evaluate(place0);
        await drag({ x: 1200, y: 650 }, { x: 1260, y: 690 }, "middle");
        const moved = (await evaluate(place0)) !== before;
        await evaluate("document.querySelector('.basic-home').click()");
        return moved;
    });
    await it("Sol tık kağıdı açar, Esc kapatır", async () => {
        await click(await at(row(hero)));
        if (!(await until(sheet))) return false;
        await press("esc");
        return until(`!(${sheet})&&${has(".joa-inventory-page-shell")}`);
    });
    await it("Ctrl + sol tık çoklu seçer, G takımı gruba toplar", async () => {
        for (const key of [hero, ship]) await click(await at(row(key)), "left", CTRL);
        if (!(await until("document.querySelectorAll('.joa-tree-row.selected').length===2"))) return false;
        await press("g");
        return until(`${h.parentOf(hero)}?.startsWith('group:')&&${h.parentOf(hero)}===${h.parentOf(ship)}`, 12000);
    });
    await it("Delete sorar, Esc vazgeçer, onay Mahzen'e kaldırır", async () => {
        await click(await at(row(place)), "left", CTRL);
        await press("del");
        if (!(await until(confirmBox))) return false;
        await press("esc");
        if (!(await until(`!(${confirmBox})`))) return false;
        await press("del");
        await until(confirmBox);
        await evaluate("document.querySelector('.joa-rune-confirm [data-yes]').click()");
        return until(`${h.parentOf(place)}===undefined`);
    });
    await home();
    await it("T vakit penceresini açar, Esc kapatır", async () => (await press("t"), await until(blocked)) && (await press("esc"), until(`!(${blocked})`)));
    await it("F1 Mavi Ay'ı açar, Esc iptal eder", async () => (await press("f1"), await until(farewell)) && (await press("esc"), until(`!(${farewell})`)));
    await it("Alt + G paleti Mevcudat'ın üstünde açar, Esc kapatır", async () => {
        await press("g", ALT);
        const shown = await until(palette);
        await h.browser.screenshot(path.join(out, "palette.png"));
        await press("esc");
        return shown && until("!document.querySelector('.alek-emoji-keyboard')");
    });
    await it("Alt + G kağıtta: Esc önce paleti kapatır", async () => {
        await evaluate(`${S.bridge}.openJoAEntitySheet(${json(hero)},{origin:'inventory'})`);
        await until(sheet);
        await press("g", ALT);
        if (!(await until(palette))) return false;
        await press("esc");
        return until(`!document.querySelector('.alek-emoji-keyboard')&&${sheet}`);
    });
    await home();
    // The list itself: the keys on it work while it is open, and F-keys never reach the browser.
    const openGuide = async () => (await click(await at(".basic-help")), until(guide));
    await it("Kısayol listesi Esc ile kapanır", async () => (await openGuide()) && (await press("esc"), until(`!(${guide})`)));
    await it("Liste açıkken F1 çalışır", async () => {
        await openGuide();
        await press("f1");
        const shown = await until(`${farewell}&&!(${guide})`);
        await press("esc");
        return shown && until(`!(${farewell})`);
    });
    await it("Liste açıkken T çalışır", async () => (await openGuide()) && (await press("t"), until(`${blocked}&&!(${guide})`)));
    await home();
    await it("Liste açıkken K çalışır", async () => (await openGuide()) && (await added("k"))?.type === "character" && until(`!(${guide})`));
    await home();
    await it("Liste açıkken F3 tarayıcıya sızmaz; F11 tarayıcıya kalır", async () => {
        await openGuide();
        await evaluate("window.__keys.length=0");
        await press("f3");
        await press("f11");
        return (await evaluate("window.__keys.join()")) === "F3:true,F11:false";
    });
    await home();
    await it("Masa paneli ve sohbet Esc ile kapanır", async () => {
        for (const target of [".joa-table-pill", ".joa-chat-form input"]) {
            if (!(await evaluate(panelOpen))) await click(await at(".joa-table-pill"));
            if (target !== ".joa-table-pill") await click(await at(target));
            await press("esc");
            if (!(await until(`!(${panelOpen})`))) return false;
        }
        return (await added("k"))?.type === "character";
    });
    await home();
    await it("Tavern: Ctrl + tık kağıdı açar, Esc Tavern'e döner", async () => {
        await evaluate(`${S.bridge}.toggleJoAEntityTavern(${json(hero)})`);
        await click(await at(".basic-tavern"));
        if (!(await until(has(".tavern-stage .speaker-chip")))) return false;
        await delay(400);
        await click(await at(".speaker-chip"), "left", CTRL);
        if (!(await until(sheet))) return false;
        await press("esc");
        return until(`!(${sheet})&&${has(".tavern-stage")}&&window.__alekCurrentPrimarySurface==='tavern'`);
    });
    await it("Tavern: Alt + G paleti yazıya harf ekler", async () => {
        await evaluate("document.getElementById('tavernTextInput').focus()");
        await press("g", ALT);
        if (!(await until(palette))) return false;
        await evaluate("document.querySelector('.emoji-keyboard-grid button').click()");
        const typed = await evaluate("document.getElementById('tavernTextInput').value.length>0");
        await press("esc");
        return typed && until("!document.querySelector('.alek-emoji-keyboard')");
    });
}

async function playerKeys(h) {
    const { press, until, evaluate, at, click, added, home, cards } = h;
    const it = (name, task) => check("Oyuncu", name, task);
    await it("Karakter daveti Esc ile kapanır", async () => (await until(has(".joa-first-character"), 15000)) && (await press("esc"), until(`!(${has(".joa-first-character")})`)));
    await it("K kendi karakterini kurar", async () => (await added("k"))?.type === "character");
    await delay(2500);
    await home();
    await evaluate("window.__joaNotices.length=0");
    const inside = "kendi karakterinin içine";
    const warnings = { k: "Anlatıcı açar", m: inside, c: inside, g: "Seyahat gruplarını yalnız Anlatıcı", t: "Oyun vaktini yalnız Anlatıcı" };
    for (const [key, text] of Object.entries(warnings))
        await it(`${key.toUpperCase()} yetkisizken yalnız uyarır`, async () => {
            const before = (await cards()).length;
            await press(key);
            return (await until(`${notices}.some(x=>String(x).includes(${json(text)}))`)) && (await cards()).length === before;
        });
    await it("Alt + G açılır; masaya yazmadığı için reddedilmez", async () => {
        await press("g", ALT);
        const shown = await until(palette);
        await delay(2500);
        await press("esc");
        await delay(2500);
        return shown && (await evaluate(refusals)) === 0;
    });
    await it("Reddedilen seyahat grubu geri alınır, yazım döngüsü olmaz", async () => {
        await evaluate(`${S.bridge}.createJoATravelGroup({x:0,z:0,placedOnMap:false})`);
        await until(`${refusals}>0`, 8000);
        await delay(2500);
        const settled = await evaluate(refusals);
        await delay(4000);
        return settled > 0 && (await evaluate(refusals)) === settled;
    });
    await it("F1 → aya tıklayınca lobiye döner", async () => {
        await press("f1");
        if (!(await until(farewell))) return false;
        await delay(500);
        await click(await at(".alek-cosmic-farewell .alek-opening-moon"));
        return until("location.pathname==='/'", 10000);
    });
}

async function main() {
    const dataRoot = fs.mkdtempSync(path.join(os.tmpdir(), "joa-web-keys-"));
    const server = createServer(loadConfig(["--data", dataRoot, "--port", "0"], {}));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    server.joa.setPublicUrl(base);
    const browsers = [];
    try {
        const master = await launchBrowser();
        browsers.push((check.browser = master));
        await watchKeys(master);
        const invite = await S.createTable(master, base, { name: "Anlatıcı Ayla", password: "ayla-1234" });
        await S.enter(master, "Anlatıcı");
        await master.evaluate(S.recordNotices);
        await masterKeys(hands(master));
        const player = await launchBrowser();
        browsers.push((check.browser = player));
        await S.signIn(player, invite, { name: "Oyuncu Deniz", password: "deniz-1234" });
        await S.enter(player, "Oyuncu");
        await player.evaluate(S.recordNotices);
        await playerKeys(hands(player));
        for (const browser of browsers) for (const problem of browser.problems) results.push({ who: "konsol", name: problem, failure: "konsol hatası" });
    } finally {
        for (const browser of browsers) await browser.close().catch(() => {});
        server.joa.hub.close();
        server.close();
        server.closeAllConnections?.();
        fs.rmSync(dataRoot, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
    }
    const failed = results.filter((result) => result.failure);
    console.log(failed.length ? `\n${failed.length}/${results.length} kontrol başarısız: ${json(failed)}` : `\nKısayol kabulü tamam: ${results.length} kontrol.`);
    process.exit(failed.length ? 1 : 0);
}

main().catch((error) => (console.error(error), process.exit(1)));
