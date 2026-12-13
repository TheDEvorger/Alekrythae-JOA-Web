"use strict";
// Real-browser acceptance for the web table: a master and a player in two headless browsers
// share one adventure. Accounts, character ownership and permissions are exercised from both
// sides, and a third fresh browser proves that name + password bring back the same player.
// Synthetic temporary data only; user saves are untouched.
process.removeAllListeners("warning");
process.on("warning", (warning) => {
    if (warning.name !== "ExperimentalWarning") console.warn(warning);
});
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadConfig } = require("../server/config");
const { createServer } = require("../server/http/app");
const { launchBrowser } = require("./web-browser.cjs");
const S = require("./web-smoke-steps.cjs");

const root = path.resolve(__dirname, "..");
// --tunnel: players join through a real Cloudflare quick tunnel; the master stays on localhost.
const viaTunnel = process.argv.includes("--tunnel");
const out = path.join(root, "artifacts", viaTunnel ? "web-multiplayer-tunnel" : "web-multiplayer");
const MASTER = { name: "Anlatıcı Ayla", password: "ayla-1234" };
const PLAYER = { name: "Oyuncu Deniz", password: "deniz-1234" };
const json = JSON.stringify;

async function main() {
    const dataRoot = fs.mkdtempSync(path.join(os.tmpdir(), "joa-web-smoke-"));
    const server = createServer(loadConfig(["--data", dataRoot, "--port", "0"], {}));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const host = S.hostSwitch(server);
    const base = `http://127.0.0.1:${server.address().port}`;
    const browsers = [];
    const report = { startedAt: new Date().toISOString(), base, checks: [], timings: {}, problems: {} };
    const check = (name) => (report.checks.push(name), console.log(`· ${name}`));
    let publicBase = base,
        stopTunnel = () => {};
    try {
        if (viaTunnel) {
            const opened = await S.openTunnel(root, server.address().port);
            ({ url: publicBase, stop: stopTunnel } = opened);
            report.publicBase = publicBase;
            if (opened.server.canCreate !== false) throw Error("Tünelden gelen istek host makinesi sayıldı");
            check(`Gerçek Cloudflare tüneli açıldı (${new URL(publicBase).host}); tünelden gelen istek host sayılmıyor`);
        }
        // Without --tunnel the local address stands in for the address "Masayı Aç" would publish.
        server.joa.setPublicUrl(publicBase);
        const master = await launchBrowser();
        const player = await launchBrowser();
        browsers.push(master, player);
        const both = [[master, "Anlatıcı"], [player, "Oyuncu"]];

        let started = Date.now();
        const invite = await S.createTable(master, base, MASTER);
        if (!invite.startsWith(`${publicBase}/?masa=`)) throw Error(`Davet bağlantısı genel adresi kullanmıyor: ${invite}`);
        check("Lobi: Anlatıcı adı ve parolasıyla masayı kurdu, davet bağlantısını aldı");
        await S.enter(master, "Anlatıcı");
        report.timings.masterEnterMs = Date.now() - started;
        await master.key("k", "KeyK", 75);
        await master.wait(`${S.characterKeys}.length===1`, "K ile NPC");
        const npc = await master.evaluate(`${S.characterKeys}[0]`);
        await S.closeSheet(master);
        check("Anlatıcı K ile bir NPC açtı (sahipsiz, Anlatıcının yönetiminde)");

        started = Date.now();
        await S.signIn(player, invite, PLAYER);
        await S.enter(player, "Oyuncu");
        await player.evaluate(S.recordNotices);
        report.timings.playerEnterMs = Date.now() - started;
        await player.wait("!!document.querySelector('.joa-first-character')", "karakter kurma daveti", 15000);
        await player.click(".joa-first-character .joa-table-primary");
        await player.wait("JoaAccess.ownsAny()&&!!document.querySelector('.character-detail-open')&&document.querySelector('[data-joa-entity-key]')?.dataset.joaLocked==='false'", "kendi kağıdı açık", 20000);
        const pc = `character:${await player.evaluate("Object.keys(JoaAccess.owners()).find(id=>JoaAccess.owners()[id]===JoaAccess.me)")}`;
        const pcName = await player.evaluate(S.detail(pc, "name"));
        await S.closeSheet(player);
        check(`Oyuncu davetle girip parolasını belirledi; karakter kurma ekranı açıldı ve "${pcName}" onun oldu`);
        for (const [browser, label] of both)
            await browser.wait("JoaLive.transport()==='websocket'&&JoaLive.status()==='online'", `${label}: WebSocket canlı kanalı`, 10000);
        await master.wait(`JoaAccess.owners()[${json(pc.slice(10))}]===${json(await player.evaluate("JoaAccess.me"))}`, "Anlatıcı sahipliği görüyor", 10000);
        check("Canlı kanal WebSocket; Anlatıcı oyuncunun karakterini ve sahipliğini anında görüyor");

        await master.evaluate(S.update(npc, { description: "Anlatıcının notu", storyRole: "Rehber" }));
        started = Date.now();
        await player.wait(`${S.detail(npc, "description")}==="Anlatıcının notu"`, "canlı eşitleme", 15000);
        report.timings.liveSyncMs = Date.now() - started;
        await player.evaluate(S.update(pc, { storyUse: "Yol gösterir" }));
        await master.wait(`${S.detail(pc, "storyUse")}==="Yol gösterir"`, "oyuncunun kendi düzenlemesi", 15000);
        check(`Canlı eşitleme: Anlatıcının NPC notu oyuncuya ${report.timings.liveSyncMs} ms'de, oyuncunun kendi kağıdı Anlatıcıya ulaştı`);

        // Defaults the player's client fills into records it only reads must not count as refusals.
        const refusals = `window.__joaNotices.filter(([,name])=>name==='joa:changes-refused').length`;
        if ((await player.evaluate(refusals)) !== 0) throw Error(`Oyuncu bir şey değiştirmeden red bildirimi aldı: ${json(await player.evaluate("window.__joaNotices"))}`);
        if ((await player.evaluate(S.update(npc, { storyRole: "Hain" }))) !== false) throw Error("Oyuncu NPC'yi düzenleyebildi");
        await player.evaluate(S.forceUpdate(npc, { storyRole: "Hain" }));
        await player.wait(`${S.detail(npc, "storyRole")}==="Rehber"`, "oyuncunun yetkisiz düzenlemesi geri alındı", 15000);
        await player.wait(`${refusals}===1&&${S.noticeHas("Yetkin olmayan değişiklikler")}`, "red uyarısı", 8000);
        if ((await master.evaluate(S.detail(npc, "storyRole"))) !== "Rehber") throw Error("Yetkisiz düzenleme Anlatıcıya ulaştı");
        report.playerNotices = await player.evaluate("window.__joaNotices");
        check("Oyuncu NPC'yi değiştiremedi: arayüz engelledi, zorlanan yazımı sunucu geri aldı ve yalnız bunun için uyarıldı");

        if ((await master.evaluate(S.update(pc, { storyUse: "Anlatıcı yazdı" }))) !== false) throw Error("Anlatıcı oyuncu kağıdını düzenleyebildi");
        await master.evaluate(S.forceUpdate(pc, { storyUse: "Anlatıcı yazdı" }));
        await master.wait(`${S.detail(pc, "storyUse")}==="Yol gösterir"`, "Anlatıcının yetkisiz düzenlemesi geri alındı", 15000);
        await player.delay(800);
        if ((await player.evaluate(S.detail(pc, "storyUse"))) !== "Yol gösterir") throw Error("Anlatıcı oyuncunun kağıdını değiştirdi");
        await master.evaluate(`${S.bridge}.openJoAEntitySheet(${json(pc)},{origin:'inventory'})`);
        await master.wait(`!!document.querySelector('.character-detail-open')&&document.querySelector('[data-joa-entity-key=${json(pc)}]')?.dataset.joaLocked==='true'&&!!document.querySelector('.joa-sheet-lock')`,
            "Anlatıcıda kilitli kağıt", 15000);
        await master.screenshot(path.join(out, "master-locked-sheet.png"));
        await S.closeSheet(master);
        check("Anlatıcı oyuncunun kağıdını yalnız görebildi: kağıt kilitli, zorlanan yazımı sunucu geri aldı");

        await master.key("k", "KeyK", 75);
        await master.wait(`${S.characterKeys}.length===3`, "ikinci NPC");
        const gift = await master.evaluate(`${S.characterKeys}.find(k=>k!==${json(npc)}&&k!==${json(pc)})`);
        await S.closeSheet(master);
        if (!(await master.evaluate(`${S.bridge}.moveJoAEntity(${json(gift)},${json(pc)})`))) throw Error("Anlatıcı karaktere kart veremedi");
        const placeOf = (key) => `__alekLiveSyncPort.records().characters.characters.find(c=>'character:'+c.id===${json(key)})?.containerKey`;
        await master.wait(`${placeOf(gift)}===${json(pc)}`, "hediye Anlatıcıda taşındı", 15000);
        await player.wait(`${placeOf(gift)}===${json(pc)}`, "hediye oyuncuda", 15000);
        if ((await master.evaluate(S.update(gift, { description: "geri al" }))) !== false) throw Error("Anlatıcı verdiği kartı değiştirebildi");
        await player.evaluate(S.update(gift, { description: "Artık benim" }));
        await master.wait(`${S.detail(gift, "description")}==="Artık benim"`, "oyuncu hediyeyi düzenledi", 15000);
        check("Anlatıcı oyuncunun karakterine bir kart verdi; kart artık oyuncunun, Anlatıcı onu değiştiremiyor");

        await player.key("k", "KeyK", 75);
        await player.delay(1200);
        if ((await player.evaluate(`${S.characterKeys}.length`)) !== 3) throw Error("Oyuncu ikinci karakteri açabildi");
        if ((await player.evaluate("JoaAccess.allow('time')")) !== false || (await master.evaluate("JoaAccess.allow('time')")) !== true)
            throw Error("T (vakit) yetkisi yanlış");
        check("Oyuncu K ile ikinci karakter açamadı ve T ile vakti ilerletemedi; Anlatıcı ikisini de yapabilir");

        Object.assign(report.timings, await S.sheetLive(master, player, { npc, pc }));
        check(`Kağıt açıkken canlı: NPC kağıdı ${report.timings.readOnlySheetMs} ms, açık kağıda verilen kart ${report.timings.cardIntoOpenSheetMs} ms; ` +
            "ilgisiz değişiklik kağıdı bozmadı, yazarken bekledi, odak ve yazı korundu, iki yönde de kayıt sürdü");

        await player.evaluate("JoaLive.sendChat('Merhaba masa!')");
        await master.wait(S.chatHas("Merhaba masa!"), "sohbet", 10000);
        await master.evaluate("JoaLive.sendChat('/zar 3d6')");
        await player.wait(S.chatHas("3d6"), "zar", 10000);
        check("Masa sohbeti ve sunucu zarı iki tarafa ulaştı");

        await player.cdp.call("Page.reload");
        await S.enter(player, "Oyuncu (yenileme)");
        await player.wait(`JoaAccess.ready()&&JoaAccess.owners()[${json(pc.slice(10))}]===JoaAccess.me&&${S.detail(pc, "storyUse")}==="Yol gösterir"`, "kalıcılık", 15000);
        if (await player.evaluate("!!document.querySelector('.joa-first-character')")) throw Error("Karakteri olan oyuncuya kurma daveti açıldı");
        check("Oyuncu sayfayı yenileyince karakteri ve kayıtları sunucudan aynen geldi");

        const laptop = await launchBrowser();
        browsers.push(laptop);
        const wrong = await S.signIn(laptop, invite, { ...PLAYER, password: "yanlis-parola" }, { expectError: true });
        if (!/parola yanlış/i.test(wrong)) throw Error(`Yanlış parola kabul edildi: ${wrong}`);
        await S.signIn(laptop, invite, PLAYER);
        await S.enter(laptop, "Oyuncu (başka tarayıcı)");
        await laptop.wait(`JoaAccess.ready()&&JoaAccess.owners()[${json(pc.slice(10))}]===JoaAccess.me`, "aynı kimlik", 15000);
        await laptop.close();
        browsers.pop();
        check("Çerezi olmayan yeni bir tarayıcıda yanlış parola reddedildi; doğru ad + parola aynı oyuncuyu ve karakterini getirdi");

        // A string written by someone else that reaches innerHTML must not run: the page CSP blocks inline handlers.
        await master.evaluate(S.update(npc, { description: '<img src="data:image/png;base64,AA" onerror="window.__pwned=1">' }));
        await player.wait(`(${S.detail(npc, "description")}||"").includes("onerror")`, "zararlı metin eşitlendi", 15000);
        await player.evaluate(`(()=>{const d=document.createElement("div");d.innerHTML=${S.detail(npc, "description")};document.body.append(d);})()`);
        await player.delay(800);
        if (await player.evaluate("window.__pwned===1")) throw Error("Satır içi olay işleyicisi çalıştı: CSP etkin değil");
        for (const browser of [master, player]) browser.problems.splice(0, Infinity, ...browser.problems.filter((p) => !/Content Security Policy/i.test(p)));
        check("CSP: başkasının yazdığı satır içi işleyici (onerror) çalışmadı");

        // html-guard.js: markup that would leave or restyle the page never gets in; ordinary markup stays.
        const here = await master.evaluate("location.href");
        const guarded = await master.evaluate(`(()=>{const d=document.createElement("div");document.body.append(d);d.insertAdjacentHTML("beforeend",
            '<meta http-equiv="refresh" content="0;url=/baska"><style>body{display:none}</style><a href="java&#x09;script:alert(1)" style="color:red" onclick="x()">a</a>'+
            '<svg><a href="javascript:alert(1)"></a></svg>');const a=d.querySelector("a");const r={meta:!!d.querySelector("meta"),style:!!d.querySelector("style"),
            href:a.hasAttribute("href"),click:a.hasAttribute("onclick"),color:a.style.color,svg:d.querySelector("svg a").hasAttribute("href")};d.remove();return r;})()`);
        await master.delay(1200);
        // Edge reports (and never runs) an injected on…= attribute while the guard parses it inertly.
        master.problems.splice(0, Infinity, ...master.problems.filter((p) => !/Content Security Policy/i.test(p)));
        if (json(guarded) !== json({ meta: false, style: false, href: false, click: false, color: "red", svg: false }) || (await master.evaluate("location.href")) !== here)
            throw Error(`HTML koruyucusu tehlikeli işaretleri bıraktı: ${json(guarded)}`);
        const marked = '<b data-joa-probe>Kalın</b><meta http-equiv="refresh" content="0;url=/x">';
        await player.evaluate(S.update(pc, { description: marked }));
        const plain = json(marked.replace(/</g, "‹"));
        for (const [browser, label] of both) await browser.wait(`${S.detail(pc, "description")}===${plain}`, `${label}: oyuncunun HTML'i düz metin`, 15000);
        await master.evaluate(`${S.bridge}.openJoAEntitySheet(${json(pc)},{origin:'inventory'})`);
        await master.wait("!!document.querySelector('.character-detail-open')", "Anlatıcıda oyuncu kağıdı", 15000);
        for (const [browser, label] of both) if (await browser.evaluate("!!document.querySelector('[data-joa-probe],meta[http-equiv]')")) throw Error(`${label}: işaret öğeye dönüştü`);
        await S.closeSheet(master);
        check("Oyuncunun yazdığı HTML sunucuda düz metne çevrildi; koruyucu meta yönlendirme, stil, olay ve javascript: adreslerini dışarıda tuttu");

        for (const [browser, label] of both) {
            await browser.evaluate("window.__alekOpenTavernHome()");
            await browser.wait("!!document.querySelector('.tavern-stage #tavernTextInput')", `${label}: Tavern`);
        }
        await player.evaluate(`${S.bridge}.toggleJoAEntityTavern(${json(pc)})`);
        await player.evaluate("(()=>{const c=document.getElementById('tavernTextInput');c.value='Yarım taslak';c.focus();c.setSelectionRange(5,5);})()");
        await S.sayAsMeggy(master, "Anlatıcı kapıyı açar.");
        await player.wait(S.logHas("Anlatıcı kapıyı açar."), "Tavern mesajı oyuncuda", 15000);
        const draft = await player.evaluate("(()=>{const c=document.getElementById('tavernTextInput');return {v:c.value,f:document.activeElement===c,s:c.selectionStart};})()");
        if (draft.v !== "Yarım taslak" || !draft.f || draft.s !== 5) throw Error(`Taslak korunmadı: ${json(draft)}`);
        check("Tavern: Anlatıcının (Meggy) sözü oyuncuya geldi; oyuncunun yarım taslağı, odağı ve imleci korundu");
        await Promise.all([S.sayAsMeggy(master, "Aynı anda A"), S.sayAs(player, pcName, "Aynı anda B")]);
        for (const [browser, label] of both)
            await browser.wait(`${S.logHas("Aynı anda A")}&&${S.logHas("Aynı anda B")}`, `${label}: eşzamanlı Tavern mesajları`, 15000);
        await S.sayAsMeggy(player, "Meggy'yi ben konuşturayım");
        await player.delay(1200);
        if (await master.evaluate(S.logHas("Meggy'yi ben konuşturayım"))) throw Error("Oyuncu Meggy'yi konuşturabildi");
        check("Tavern: oyuncu kendi karakteriyle konuştu (eşzamanlı sözler kayıpsız); Meggy'yi yalnız Anlatıcı konuşturabiliyor");

        const panelVisible = "(()=>{const p=document.querySelector('.joa-table-panel');if(!p||p.hidden)return false;" +
            "const r=p.querySelector('.joa-table-pill').getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!hit&&p.contains(hit);})()";
        for (const [browser, label] of both) await browser.wait(panelVisible, `${label}: masa paneli görünür`, 5000);
        for (const [browser, name] of [[master, "master"], [player, "player"]]) {
            await browser.evaluate("JoaTablePanel.open()");
            await browser.wait(`document.querySelector('.joa-table-roster')?.textContent.includes(${json(pcName)})`, `${name}: oyuncu listesi`, 8000);
            await browser.delay(300);
            await browser.screenshot(path.join(out, `${name}-tavern.png`));
        }
        check("Masa paneli: oyuncu listesi kimin hangi karaktere sahip olduğunu iki tarafta da gösteriyor");

        // The host closes the table: both pages lock; keys and typing stop; an edit in flight is kept.
        const composer = "document.getElementById('tavernTextInput')";
        await player.evaluate(`(()=>{const c=${composer};c.value='Kopuk taslak';c.focus();c.setSelectionRange(3,3);})()`);
        const seen = [master.problems.length, player.problems.length];
        started = Date.now();
        await host.down();
        await player.evaluate(S.update(pc, { storyUse: "Kopukken yazıldı" }));
        for (const [browser, label] of both) await browser.wait(S.lockShown("connection"), `${label}: bağlantı koptu ekranı`, 10000);
        report.timings.lockMs = Date.now() - started;
        await player.evaluate("window.__keysSeen=0;document.addEventListener('keydown',()=>window.__keysSeen++)");
        await player.key("k", "KeyK", 75);
        await player.delay(300);
        const blocked = await player.evaluate(`({keys:window.__keysSeen,value:${composer}.value,focused:document.activeElement===${composer}})`);
        if (blocked.keys !== 0 || blocked.value !== "Kopuk taslak" || blocked.focused) throw Error(`Kilitli sayfa girdi aldı: ${json(blocked)}`);
        await player.screenshot(path.join(out, "player-offline.png"));
        await host.up();
        started = Date.now();
        for (const [browser, label] of both)
            await browser.wait("JoaConnectionLock.mode()===''&&JoaLive.status()==='online'", `${label}: kilit kalktı`, 30000);
        report.timings.unlockMs = Date.now() - started;
        await master.wait(`${S.detail(pc, "storyUse")}==="Kopukken yazıldı"`, "kopma anındaki değişiklik kaydedildi", 15000);
        const back = await player.evaluate(`({value:${composer}?.value,focused:document.activeElement===${composer},at:${composer}?.selectionStart})`);
        if (back.value !== "Kopuk taslak" || !back.focused || back.at !== 3) throw Error(`Taslak/odak geri gelmedi: ${json(back)}`);
        report.outageErrors = S.takeOutageErrors(master, seen[0]) + S.takeOutageErrors(player, seen[1]);
        check(`Host kapandı: iki sayfa ${report.timings.lockMs} ms'de kilitlendi, tuş ve yazı geçmedi; host dönünce kilit ` +
            `${report.timings.unlockMs} ms'de kalktı, kopma anındaki değişiklik kaydedildi, Tavern taslağı ve imleç korundu`);

        // The master resets the player's password: the player's page locks with the session notice.
        const playerId = await player.evaluate("JoaAccess.me");
        const seenPlayer = player.problems.length;
        if (!(await master.evaluate(`JoaTransport.rpc('mp.player.resetPassword',{playerId:${json(playerId)}}).then(r=>r.ok)`)))
            throw Error("Anlatıcı oyuncunun parolasını sıfırlayamadı");
        await player.wait(S.lockShown("session"), "oturum kapandı ekranı", 20000);
        await player.screenshot(path.join(out, "player-session-lost.png"));
        if ((await master.evaluate("JoaConnectionLock.mode()")) !== "") throw Error("Anlatıcının sayfası da kilitlendi");
        await player.delay(viaTunnel ? 5000 : 2000); // refused requests still on their way through a tunnel
        report.outageErrors += S.takeOutageErrors(player, seenPlayer);
        check("Anlatıcı oyuncunun parolasını sıfırlayınca oyuncunun sayfası 'oturum kapandı' ekranıyla kilitlendi");
        report.problems = { master: master.problems, player: player.problems };
        const guardStats = "({cleaned:JoaHtmlGuard.cleaned(),samples:JoaHtmlGuard.samples()})";
        report.htmlGuard = { master: await master.evaluate(guardStats), player: await player.evaluate(guardStats) };
        report.ok = true;
    } catch (error) {
        report.ok = false;
        report.error = String(error?.stack || error);
        report.problems = Object.fromEntries(browsers.map((b, i) => [["master", "player", "laptop"][i], b.problems]));
        const probe = `(() => { const live = window.__alekLiveSyncPort; return { status: JoaLive.status(), sync: JoaRemoteApply.state(),
            ready: live?.ready(), busy: live?.busy(), folder: live?.folder(), owners: window.JoaAccess?.owners(), me: window.JoaAccess?.me,
            surface: window.__alekCurrentPrimarySurface, inflight: JoaTransport.debug(), notices: window.__joaNotices }; })()`;
        report.diagnostics = [];
        for (const browser of browsers) report.diagnostics.push(await browser.evaluate(probe).catch((e) => String(e)));
        console.log(json(report.diagnostics));
        for (const [index, browser] of browsers.entries()) await browser.screenshot(path.join(out, `failure-${index}.png`)).catch(() => {});
    } finally {
        for (const browser of browsers) await browser.close().catch(() => {});
        stopTunnel();
        server.joa.hub.close();
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(dataRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
        fs.mkdirSync(out, { recursive: true });
        fs.writeFileSync(path.join(out, "result.json"), JSON.stringify(report, null, 2));
    }
    console.log(report.ok ? "WEB MULTIPLAYER OK" : `WEB MULTIPLAYER FAILED\n${report.error}`);
    for (const [who, list] of Object.entries(report.problems || {})) if (list?.length) console.log(`${who} hataları:\n  ${list.join("\n  ")}`);
    process.exitCode = report.ok ? 0 : 1;
}

void main();
