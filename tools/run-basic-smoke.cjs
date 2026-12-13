"use strict";
// Actual Core/WebView2 on its private desktop, with a private host/profile and synthetic data only.
const fs = require("node:fs"), path = require("node:path"), os = require("node:os"), net = require("node:net");
const { spawn, execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, ".."), node = process.execPath;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function run() {
    if (process.argv.includes("--baseline")) throw Error("Historical baseline fixtures were retired; run the current BASIC test without --baseline.");
    const snapshotArgs = process.argv.includes("--snapshot") ? ["--snapshot", process.argv[process.argv.indexOf("--snapshot") + 1]] : [];
    const fixture = execFileSync(node, [path.join(__dirname, "prepare-webview-3d-smoke.cjs"), "--wheel", ...snapshotArgs],
        { cwd: root, encoding: "utf8" }).trim();
    const source = path.resolve(root, "../Alekrythae-Core/tests/Core.DesktopTests/bin/Debug/net10.0-windows10.0.19041.0/win-x64");
    const privateHost = fs.mkdtempSync(path.join(os.tmpdir(), "joa-basic-host-"));
    fs.cpSync(source, privateHost, { recursive: true, filter: from => !/[\\/](KozmikData|Logs)([\\/]|$)|\.log$/i.test(from) });
    const server = net.createServer();
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    await new Promise(resolve => server.close(resolve));
    const child = spawn(path.join(privateHost, "Core.DesktopTests.exe"), ["--run", path.join(fixture, "native-smoke.alek")], {
        windowsHide: true, stdio: "ignore", cwd: privateHost,
        env: { ...process.env, WEBVIEW2_USER_DATA_FOLDER: path.join(privateHost, "profile"),
            WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-address=127.0.0.1 --remote-debugging-port=${port}` },
    });
    let socket, inspect, debugCall, exited = false, processError;
    child.once("exit", () => { exited = true; }); child.once("error", error => { processError = error; exited = true; });
    try {
        let url;
        for (let until = Date.now() + 45000; !url && Date.now() < until && !exited;) {
            try { url = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === "page")?.webSocketDebuggerUrl; }
            catch (_) {} if (!url) await delay(100);
        }
        if (!url) throw processError || Error("Private WebView did not become available");
        socket = new WebSocket(url);
        const pending = new Map(); let sequence = 0;
        socket.addEventListener("message", event => {
            const result = JSON.parse(event.data), entry = pending.get(result.id);
            if (entry) { pending.delete(result.id); clearTimeout(entry.timer); result.error ? entry.reject(Error(JSON.stringify(result.error))) : entry.resolve(result.result); }
        });
        await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
        const call = (method, params = {}) => new Promise((resolve, reject) => {
            const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error("CDP timeout: " + method)); }, 10000);
            pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
        });
        const evaluate = async expression => {
            const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
            if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
            return r.result?.value;
        };
        inspect = evaluate; debugCall = call;
        const wait = async (expression, label) => {
            for (let until = Date.now() + 60000; Date.now() < until;) { if (await evaluate(expression)) return; await delay(50); }
            throw Error("Timed out: " + label);
        };
        const key = async (value, code = value, virtual = value.charCodeAt(0)) => {
            for (const type of ["keyDown", "keyUp"]) await call("Input.dispatchKeyEvent", { type, key: value, code, windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual });
        };
        const click = async selector => {
            await wait(`!!document.querySelector(${JSON.stringify(selector)})`, selector);
            await wait(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});if(!n)return false;
                const r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!hit&&n.contains(hit);})()`, selector + " reachable");
            const r = await evaluate(`(()=>{const n=document.querySelector(${JSON.stringify(selector)});const r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
            for (const type of ["mousePressed", "mouseReleased"]) await call("Input.dispatchMouseEvent", { type, ...r, button: "left", clickCount: 1 });
        };
        await wait("window.__ALEK_ORCHESTRATOR__?.status.phase==='running'", "startup");
        await click(".alek-opening-moon");
        await click(".adventure-card.active");
        await wait("!!document.querySelector('.adventure-start-time-modal')", "start date");
        if (await evaluate("[...document.querySelectorAll('.adventure-start-time-modal option')].filter(o=>/^\\d+\\. Ay/.test(o.textContent)).length") !== 6) throw Error("A lore year has 6 months");
        await evaluate("[...document.querySelectorAll('.adventure-start-time-modal button')].find(b=>b.textContent.trim()==='Mevcut Değerle Başla').click()");
        await wait("!document.querySelector('.adventure-start-time-modal,.adventure-portal-shade')", "adventure entered");
        await evaluate("window.__alekOpenInventoryDirect()");
        await wait("!!document.querySelector('.joa-world-shell')", "workspace");
        const workflow={evaluate,click,key,wait,call,fixture,hostPid:child.pid};
        await require("./basic-workflow-checks.cjs").shortcuts(workflow);
        if(process.argv.includes("--shortcuts-only")){
            const errors=await evaluate("window.__basicErrors");if(errors.length)throw Error(JSON.stringify(errors));
            await key("F1","F1",112);await click(".alek-cosmic-farewell .alek-opening-moon");
            for(let n=0;n<100&&!exited;n++)await delay(100);
            if(!exited)throw Error("Core did not exit");
            const report={ok:true,fixture,scope:"shortcuts, centering, close, cursors, unbounded pan, T dialog, real exit",errors};
            fs.writeFileSync(path.join(fixture,"basic-result.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));return;
        }
        {
            await wait("!!document.querySelector('.joa-inventory-page-shell')", "BASIC inventory");
            await click(".basic-portal");
            await click(".adventure-card.active");
            await wait("!!document.querySelector('.joa-inventory-page-shell')", "adventure return");
            await wait("!document.querySelector('.adventure-portal-shade')", "portal transition finished");
            await click('[data-basic="vault"]');
            await wait("!!document.querySelector('.forgotten-vault')", "vault");
            await key("Escape", "Escape", 27);
            await wait("!document.querySelector('.forgotten-vault')", "vault closed");
            await click('[data-basic="import"]');
            await wait("!!document.querySelector('.alek-v2-modal-shade')", "import dialog");
            await key("Escape", "Escape", 27);
            await wait("!document.querySelector('.alek-v2-modal-shade')", "import cancelled");
            for (const n of [2, 3, 4]) await key("F" + n, "F" + n, 111 + n);
            if (!await evaluate("!!document.querySelector('.joa-inventory-page-shell')&&!document.querySelector('.alek-cosmic-farewell,.safe-ai-fallback,.joa-map-canvas')"))
                throw Error("Retired shortcuts changed the BASIC workspace");
        }
        // Measure the actual character wheel with all 20 supplied PNG layers.
        const countBefore = await evaluate("window.__ALEK_LEGACY_BRIDGE__.listJoAInventoryEntities().length");
        await key("k", "KeyK", 75);
        await wait("window.__ALEK_LEGACY_BRIDGE__.listJoAInventoryEntities().some(x=>x.entityType==='character')", "K creates character");
        await delay(300);
        if (await evaluate("window.__ALEK_LEGACY_BRIDGE__.listJoAInventoryEntities().length") !== countBefore + 1)
            throw Error("One K keypress must create exactly one character");
        await evaluate("window.__basicFirstKey=window.__ALEK_LEGACY_BRIDGE__.listJoAInventoryEntities().find(x=>x.entityType==='character').key");
        if(process.argv.includes("--gpu-profile-only")){
            await evaluate("window.__ALEK_LEGACY_BRIDGE__.openJoAEntitySheet(window.__basicFirstKey,{origin:'inventory'})");
            if(await evaluate("!!window.AlekrythaeResourceCompositor"))await require("./resource-compositor-checks.cjs")(workflow);
            await require("./character-gpu-profile.cjs")(workflow);
            const errors=await evaluate("window.__basicErrors");if(errors.length)throw Error(JSON.stringify(errors));
            await key("Escape","Escape",27);await key("F1","F1",112);await click(".alek-cosmic-farewell .alek-opening-moon");
            for(let n=0;n<100&&!exited;n++)await delay(100);
            if(!exited)throw Error("Core did not exit");
            const report={ok:!errors.length,fixture,scope:"character sheet GPU diagnosis",errors};
            fs.writeFileSync(path.join(fixture,"basic-result.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));return;
        }
        if(process.argv.includes("--cards-only")){
            await key("Escape","Escape",27);
            await wait("!window.__alekHasHardBlockingWindow?.()&&!!document.querySelector('.joa-inventory-page-shell')", "card workspace");
            await require("./basic-polish-checks.cjs").cards(workflow);
            const errors=await evaluate("window.__basicErrors");if(errors.length)throw Error(JSON.stringify(errors));
            await key("F1","F1",112);await click(".alek-cosmic-farewell .alek-opening-moon");
            for(let n=0;n<100&&!exited;n++)await delay(100);
            if(!exited)throw Error("Core did not exit");
            const report={ok:true,fixture,scope:"four-line identity, right portrait/Tavern, trusted wheel/crop, export dialog, real exit",errors};
            fs.writeFileSync(path.join(fixture,"basic-result.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));return;
        }
        {
            await evaluate(`window.__manualRead=()=>{const d=window.__ALEK_LEGACY_BRIDGE__.getJoAEntityDetail(window.__basicFirstKey);
                return Object.fromEntries(['health','mana','stamina','metanet'].map(k=>[k,{...d[k]}]));};window.__manualStart=window.__manualRead();`);
            await evaluate("window.__ALEK_LEGACY_BRIDGE__.openJoAEntitySheet(window.__basicFirstKey,{origin:'inventory'})");
            await require("./basic-workflow-checks.cjs").sheetLayout(workflow);
            await require("./basic-polish-checks.cjs").scope(workflow);
            await require("./resource-layout-checks.cjs")(workflow);
            await require("./resource-compositor-checks.cjs")(workflow);
            await require("./character-gpu-profile.cjs")(workflow,{onlyOriginal:true});
            for (const [pool, spend, recover] of [["health", ".aia-damage", ".aia-heal"], ["mana", ".aeryth-spend", ".aeryth-regen"],
                ["stamina", ".stamina-spend-input", ".stamina-recover-input"], ["metanet", ".metanet-spend-input", ".metanet-recover-input"]]) {
                const before = await evaluate(`window.__manualRead().${pool}.current`);
                await click(spend); await call("Input.insertText", { text: "7" }); await key("Enter", "Enter", 13);
                await wait(`window.__manualRead().${pool}.current===${before - 7}`, pool + " manual decrease");
                await click(recover); await call("Input.insertText", { text: "3" }); await key("Enter", "Enter", 13);
                await wait(`window.__manualRead().${pool}.current===${before - 4}`, pool + " manual increase");
            }
            await evaluate("window.__manualExpected=window.__manualRead()");
            await key("Escape", "Escape", 27);
            await wait("!!document.querySelector('.joa-inventory-page-shell')", "return from manual resource controls");
            await evaluate("window.__ALEK_JOURNEY_SIMULATION__.advanceSeconds(36000,{persist:false})");
            if (!await evaluate("JSON.stringify(window.__manualRead())===JSON.stringify(window.__manualExpected)"))
                throw Error("Story clock changed manually managed resources");
            await click(".joa-tree-tavern-speaker");
            await wait("!!document.querySelector('.joa-tree-tavern-speaker.active')", "Tavern speaker selected");
            await click(".basic-tavern");
            await wait("!!document.querySelector('.tavern-stage .speaker-chip')", "Tavern opens with speaker");
            await click("#tavernTextInput");
            await call("Input.insertText", { text: "BASIC Meggy conversation check" });
            await require("./basic-workflow-checks.cjs").watchVoice(workflow);
            await click(".meggy-orb");
            await wait("[...document.querySelectorAll('.story-bubble-body')].some(n=>n.textContent.includes('BASIC Meggy conversation check'))", "Meggy message saved");
            await require("./basic-workflow-checks.cjs").verifyVoice(workflow);
            await click("#tavernTextInput");
            await call("Input.insertText", { text: "BASIC character conversation check" });
            await click(".speaker-chip");
            await wait("[...document.querySelectorAll('.story-bubble-body')].some(n=>n.textContent==='BASIC character conversation check')", "character message saved");
            if (!await evaluate("JSON.stringify(window.__manualRead())===JSON.stringify(window.__manualExpected)"))
                throw Error("Tavern dialogue changed manually managed resources");
            await click(".tavern-joa-gate");
            await wait("!!document.querySelector('.joa-inventory-page-shell')", "Tavern returns to Mevcudat");
            await click(".basic-tavern");
            await wait("document.querySelectorAll('.story-bubble-body').length===2", "conversation history retained after return");
            await require("./tavern-sheet-checks.cjs")(workflow);
            await delay(600);
            await call("Page.captureScreenshot", { format: "png" }).then(r => fs.writeFileSync(path.join(fixture, "basic-tavern.png"), Buffer.from(r.data, "base64")));
            await click(".tavern-joa-gate");
            await wait("!!document.querySelector('.joa-inventory-page-shell')", "return from conversation history");
        }
        await require("./basic-workflow-checks.cjs").quests(workflow);
        console.log("BASIC: resources, Tavern, voice and quests passed");
        await require("./basic-workflow-checks.cjs").advance(workflow);
        await require("./basic-polish-checks.cjs").cards(workflow);
        console.log("BASIC: circular portraits, trusted wheel zoom and backup dialog passed");
        await require("./basic-workflow-checks.cjs").markdown(workflow);
        console.log("BASIC: production Markdown passed");
        await require("./travel-group-checks.cjs")(workflow);
        console.log("BASIC: G gathers the selected team into a travel group; Delete disbands it");
        await require("./card-kind-checks.cjs")(workflow);
        console.log("BASIC: M creates a Mekân, C a Taşıt; the Mekân sheet opens and closes");
        await require("./basic-workflow-checks.cjs").paintBudget(workflow);
        await evaluate("window.__ALEK_LEGACY_BRIDGE__.openJoAEntitySheet(window.__basicFirstKey,{origin:'inventory'})");
        if(await evaluate("!!document.querySelector('[data-tab=members],#i_travel_speed,#i_jump_strength')"))throw Error("Retired character fields remain");
        await delay(600);
        await click('.tabBtn[data-tab="sheet"]');
        await click(".character-stat-circle-button");
        await wait("!!document.querySelector('.alek-stat-modal-overlay .taxonomy-energy-canvas')", "wheel");
        const metrics = await evaluate(`(async()=>{
            const canvas=document.querySelector('.alek-stat-modal-overlay .taxonomy-energy-canvas');
            let stamps=[], costs=[], started=0, draws=0;
            const p=CanvasRenderingContext2D.prototype, q=WebGL2RenderingContext.prototype;
            const image=p.drawImage, clear=q.clear, draw=q.drawArrays;let back;
            p.drawImage=function(...a){if(this.canvas===back&&!started)started=performance.now();const r=image.apply(this,a);
                if(this.canvas===canvas){back=a[0];stamps.push(performance.now());if(started)costs.push(performance.now()-started);started=0;}return r;};
            q.clear=function(...a){if(this.canvas===canvas){started=performance.now();draws=0;}return clear.apply(this,a);};
            q.drawArrays=function(...a){const r=draw.apply(this,a);if(this.canvas===canvas&&++draws===20){stamps.push(performance.now());costs.push(performance.now()-started);}return r;};
            await new Promise(r=>setTimeout(r,700));stamps=[];costs=[];const start=performance.now();
            await new Promise(r=>setTimeout(r,4000));const elapsed=performance.now()-start;
            p.drawImage=image;q.clear=clear;q.drawArrays=draw;
            const gaps=stamps.slice(1).map((v,i)=>v-stamps[i]),percentile=(a,p)=>[...a].sort((x,y)=>x-y)[Math.floor((a.length-1)*p)]||0;
            const result={frames:stamps.length,presentsPerSecond:stamps.length*1000/elapsed,p50:percentile(gaps,.5),p95:percentile(gaps,.95),
                p99:percentile(gaps,.99),drawCpuP95:percentile(costs,.95),backend:canvas.dataset.taxonomyRenderer||'canvas2d',width:canvas.width,height:canvas.height};
            document.querySelector('.alek-stat-modal-overlay').__alekClose();return result;
        })()`);
        if (metrics.frames < 15) throw Error("Wheel did not present its 20 layers: " + JSON.stringify(metrics));
        fs.writeFileSync(path.join(fixture, "wheel-metrics.json"), JSON.stringify(metrics, null, 2));
        {
            await key("Escape", "Escape", 27);
            await wait("!!document.querySelector('.joa-inventory-page-shell')", "return to inventory");
        }
        {
            await key("F1", "F1", 112);
            await wait("!!document.querySelector('.alek-cosmic-farewell')", "F1 farewell");
            await key("Escape", "Escape", 27);
            await wait("!document.querySelector('.alek-cosmic-farewell')", "cancel farewell");
            await evaluate("window.__alekNavigatePrimarySurface('inventory')");
            await wait("!!document.querySelector('.alek-cosmic-farewell')", "legacy Core F1 dispatch");
            await key("Escape", "Escape", 27);
            await wait("!document.querySelector('.alek-cosmic-farewell')", "Core dispatch cancelled");
        }
        await call("Page.captureScreenshot", { format: "png" }).then(r => fs.writeFileSync(path.join(fixture, "basic-workspace.png"), Buffer.from(r.data, "base64")));
        const runtime = await evaluate("({phase:Alekrythae.status.phase,failed:Alekrythae.status.failedModules,resources:Alekrythae.status.loadedResources.length,modules:Alekrythae.listModules()})");
        const errors = await evaluate("window.__basicErrors");
        if (errors.length) throw Error("Runtime errors: " + JSON.stringify(errors));
        const resources = await evaluate("({before:window.__manualStart,after:window.__manualRead(),manualOnly:true})");
        await require("./transfer-reload-checks.cjs")(workflow);
        console.log("BASIC: import reopens the app through Core alek.load on the imported adventure (no black about:blank)");
        const report = { ok: true, fixture, metrics, runtime, errors, resources };
        fs.writeFileSync(path.join(fixture, "basic-result.json"), JSON.stringify(report, null, 2));
        console.log(JSON.stringify(report, null, 2));
        {
            await key("F1", "F1", 112);
            await click(".alek-cosmic-farewell .alek-opening-moon");
        }
        for (let n = 0; n < 100 && !exited; n++) await delay(100);
        if (!exited) throw Error("Core did not exit after the farewell moon");
    } catch (error) {
        if (inspect) {
            try {
                const state = await inspect("({text:document.body.innerText.slice(-6000),surface:window.__alekCurrentPrimarySurface," +
                    "failed:window.Alekrythae?.status.failedModules,blocked:window.__alekHasHardBlockingWindow?.(),errors:window.__basicErrors})");
                fs.writeFileSync(path.join(fixture, "failure-dom.json"), JSON.stringify(state, null, 2));
                await debugCall("Page.captureScreenshot", { format: "png" }).then(r => fs.writeFileSync(path.join(fixture, "failure.png"), Buffer.from(r.data, "base64")));
            } catch (_) {}
        }
        const report = { ok: false, fixture, error: String(error.stack || error) };
        fs.writeFileSync(path.join(fixture, "basic-result.json"), JSON.stringify(report, null, 2));
        console.error(JSON.stringify(report, null, 2)); throw error;
    } finally {
        socket?.close(); if (!exited) child.kill();
        // Delete only the unique host copy this run created, after its job closes.
        await delay(700);
        const rel = path.relative(os.tmpdir(), privateHost);
        if (!rel.startsWith("joa-basic-host-") || rel.includes(path.sep)) throw Error("Unexpected private host path");
        fs.rmSync(privateHost, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
    }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
