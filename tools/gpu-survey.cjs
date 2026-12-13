"use strict";
// Every BASIC surface in the real Core/WebView2 host (private desktop, synthetic data): GPU engine load of the private
// host's processes, what still animates, which filters/canvases are on screen and how many composited layers exist.
// Usage: node tools/gpu-survey.cjs --label before [--snapshot native-xxxxxxxx] [--shots] [--quick]
const fs = require("node:fs"), path = require("node:path");
const { launch } = require("./native-host.cjs"), gpuSample = require("./private-gpu-sample.cjs");
const argument = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const label = argument("--label") || "survey", snapshot = argument("--snapshot");
const out = path.resolve(__dirname, "..", argument("--out") || "artifacts/basic-gpu-survey");
const variants = process.argv.includes("--quick") ? ["original"] : ["original", "anim-paused", "static", "blank"];
// :is() takes its most specific argument, so this outranks the legacy "animation:…!important" shorthands.
const ANY = ":is(#_g#_g#_g#_g#_g,*)", PAUSE = `${ANY},${ANY}::before,${ANY}::after{animation-play-state:paused!important;transition:none!important}`;
const STATIC_CSS = { "anim-paused": PAUSE, static: PAUSE, blank: PAUSE + "html,body{background:#000!important}body{visibility:hidden!important}" };
const INVENTORY = `(()=>{
    const clip=n=>{if(!n?.getBoundingClientRect)return 0;const r=n.getBoundingClientRect();
        return Math.round(Math.max(0,Math.min(r.right,innerWidth)-Math.max(r.left,0))*Math.max(0,Math.min(r.bottom,innerHeight)-Math.max(r.top,0)));};
    const seen=n=>!!n?.checkVisibility?.({visibilityProperty:true,opacityProperty:true})&&clip(n)>0;
    const name=n=>!n?'':(n.id?'#'+n.id:'')+(typeof n.className==='string'&&n.className.trim()?'.'+n.className.trim().split(/\\s+/).slice(0,3).join('.'):'')||n.tagName;
    const skip=new Set(['offset','computedOffset','easing','composite']);
    const animations=document.getAnimations().filter(a=>a.playState==='running').map(a=>{const t=a.effect?.target,timing=a.effect?.getTiming?.()||{};
        let props=[];try{props=[...new Set(a.effect.getKeyframes().flatMap(k=>Object.keys(k).filter(x=>!skip.has(x))))];}catch(_){}
        return {name:a.animationName||a.transitionProperty||'web-animation',target:name(t)+(a.effect?.pseudoElement||''),area:clip(t),visible:seen(t),
            props,iterations:timing.iterations,duration:timing.duration};}).sort((a,b)=>b.area-a.area);
    const effects=[];let willChange=0,elements=0;
    for(const n of document.querySelectorAll('body *')){elements++;const s=getComputedStyle(n);if(s.willChange!=='auto'&&seen(n))willChange++;
        if((s.filter!=='none'||s.backdropFilter!=='none'||s.mixBlendMode!=='normal')&&seen(n))
            effects.push({target:name(n),area:clip(n),filter:s.filter,backdrop:s.backdropFilter,blend:s.mixBlendMode});}
    const canvases=[...document.querySelectorAll('canvas')].filter(seen).map(n=>({target:name(n),width:n.width,height:n.height,area:clip(n)}));
    return {viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},elements,willChange,
        animationCount:animations.length,visibleAnimationCount:animations.filter(a=>a.visible).length,
        animations:animations.slice(0,40),effects:effects.sort((a,b)=>b.area-a.area).slice(0,30),canvases,
        rafPerSecond:window.__surveyRaf?.rate??null};})()`;
async function layerStats(host) {
    let latest = null;
    const off = host.on("LayerTree.layerTreeDidChange", params => { if (params.layers) latest = params.layers; });
    await host.call("LayerTree.enable");
    for (let n = 0; n < 30 && !latest; n++) await host.delay(50);
    await host.call("LayerTree.disable"); off();
    if (!latest) return null;
    const drawing = latest.filter(layer => layer.drawsContent);
    return { layers: latest.length, drawing: drawing.length,
        drawingArea: Math.round(drawing.reduce((sum, layer) => sum + layer.width * layer.height, 0)) };
}
async function sample(host, variant) {
    await host.evaluate(`(()=>{document.getElementById('gpu-survey-style')?.remove();const css=${JSON.stringify(STATIC_CSS[variant] || "")};
        if(css){const s=document.createElement('style');s.id='gpu-survey-style';s.textContent=css;document.head.append(s);}
        if(css)document.getAnimations().filter(a=>a.playState==='running'&&!(a instanceof CSSAnimation)&&!(a instanceof CSSTransition))
            .forEach(a=>{try{a.finish();}catch(_){a.pause();}});
        window.__ALEK_RENDERER__?.setAppActive?.(${!["static", "blank"].includes(variant)});})()`);
    await host.delay(600);
    await host.call("Performance.enable");
    const metric = async () => Object.fromEntries((await host.call("Performance.getMetrics")).metrics.map(m => [m.name, m.value]));
    const before = await metric(), started = Date.now();
    await host.evaluate("window.__surveyRaf&&(window.__surveyRaf.n=0,window.__surveyRaf.t=performance.now())");
    const gpu = await gpuSample(host.hostPid, { samples: 4 });
    await host.evaluate("window.__surveyRaf&&(window.__surveyRaf.rate=window.__surveyRaf.n*1000/(performance.now()-window.__surveyRaf.t))");
    const after = await metric(), seconds = (Date.now() - started) / 1000;
    const per = keyName => Math.round(((after[keyName] - before[keyName]) / seconds) * (keyName.endsWith("Duration") ? 1000 : 1) * 10) / 10;
    return { variant, gpuMean: gpu.meanEnginePercent ?? null, gpuMax: gpu.maxEnginePercent ?? null,
        gpuSamples: (gpu.samples || []).map(s => s.maxEnginePercent), gpuError: gpu.error,
        taskMsPerSecond: per("TaskDuration"), styleRecalcsPerSecond: per("RecalcStyleCount"),
        layoutsPerSecond: per("LayoutCount"), scriptMsPerSecond: per("ScriptDuration") };
}
async function survey(host, report, name, { settle = 1500 } = {}) {
    await host.delay(settle);
    const inventory = await host.evaluate(INVENTORY), results = [];
    const layers = process.argv.includes("--layers") ? await layerStats(host) : null;
    for (const variant of variants) results.push(await sample(host, variant));
    await host.evaluate("document.getElementById('gpu-survey-style')?.remove();window.__ALEK_RENDERER__?.setAppActive?.(true)");
    inventory.rafPerSecond = await host.evaluate("window.__surveyRaf?.rate??null");
    if (process.argv.includes("--shots")) await host.screenshot(path.join(out, `${label}-${name}.png`));
    const entry = { name, results, layers, inventory };
    report.surfaces.push(entry);
    const original = results[0];
    console.log(`${name.padEnd(22)} GPU ${String(original.gpuMean?.toFixed?.(1)).padStart(5)} %  ` +
        results.slice(1).map(r => `${r.variant} ${r.gpuMean?.toFixed?.(1)}`).join("  ") +
        `  anim ${inventory.visibleAnimationCount}/${inventory.animationCount}  layers ${layers?.drawing}/${layers?.layers}` +
        `  task ${original.taskMsPerSecond} ms/s  style ${original.styleRecalcsPerSecond}/s`);
}
async function run() {
    fs.mkdirSync(out, { recursive: true });
    const host = await launch({ snapshot, timeoutSeconds: 900 });
    const report = { label, date: new Date().toISOString(), snapshot: snapshot || null, fixture: path.basename(host.fixture), variants,
        method: "Private Core.DesktopTests desktop, synthetic data. GPU = highest GPU-engine utilisation of the private host's processes, " +
            "mean of four 1 s samples. anim-paused pauses every running animation (Web Animations API); static also stops the canvas " +
            "renderer; blank hides the body (floor).",
        surfaces: [] };
    const { evaluate, wait, click, key } = host;
    let ok = false;
    try {
        await wait("window.__ALEK_ORCHESTRATOR__?.status.phase==='running'", "startup");
        await evaluate(`(()=>{if(window.__surveyRaf)return;const raf=window.requestAnimationFrame;window.__surveyRaf={n:0,t:performance.now(),rate:null};
            window.requestAnimationFrame=function(callback){window.__surveyRaf.n++;return raf.call(window,callback);};})()`);
        await wait("!!document.querySelector('.alek-opening-moon')", "opening moon");
        await survey(host, report, "opening", { settle: 7000 });
        await click(".alek-opening-moon");
        await wait("!!document.querySelector('.adventure-card.active')", "adventure cards");
        await survey(host, report, "adventure-select", { settle: 2500 });
        await click(".adventure-card.active");
        await wait("!!document.querySelector('.adventure-start-time-modal')", "start date");
        await survey(host, report, "start-time-modal");
        await evaluate("[...document.querySelectorAll('.adventure-start-time-modal button')].find(b=>b.textContent.trim()==='Mevcut Değerle Başla').click()");
        await wait("!document.querySelector('.adventure-start-time-modal,.adventure-portal-shade')", "adventure entered");
        await evaluate("window.__alekOpenInventoryDirect()");
        await wait("!!document.querySelector('.joa-inventory-page-shell')", "Mevcudat");
        await survey(host, report, "mevcudat-empty", { settle: 2500 });
        await key("k", "KeyK", 75);
        await wait("window.__ALEK_LEGACY_BRIDGE__.listJoAInventoryEntities().some(x=>x.entityType==='character')", "K creates character");
        await evaluate("window.__surveyKey=window.__ALEK_LEGACY_BRIDGE__.listJoAInventoryEntities().find(x=>x.entityType==='character').key");
        await host.delay(300); await key("Escape", "Escape", 27);
        await wait("!window.__alekHasHardBlockingWindow?.()&&!!document.querySelector('.joa-inventory-page-shell')", "card workspace");
        await survey(host, report, "mevcudat-one-card");
        await click(".basic-help");
        await wait("!!document.querySelector('.basic-shortcut-panel')", "shortcuts");
        await survey(host, report, "shortcuts-panel", { settle: 800 });
        await key("Escape", "Escape", 27);
        await key("t", "KeyT", 84);
        await wait("!!document.querySelector('.basic-clock-panel')", "story clock");
        await survey(host, report, "story-clock-modal", { settle: 800 });
        await key("Escape", "Escape", 27);
        await wait("!document.querySelector('.basic-clock-panel')", "story clock closed");
        await evaluate("setTimeout(()=>window.__ALEK_LEGACY_BRIDGE__.openJoAEntitySheet(window.__surveyKey,{origin:'inventory'}),0)");
        await wait("!!document.querySelector('.character-detail-panel .tabBtn')", "sheet");
        await survey(host, report, "sheet-opened", { settle: 2500 });
        for (const tab of ["sheet", "yetenek", "envanter", "gorevler", "journal"]) {
            await click(`.tabBtn[data-tab="${tab}"]`);
            await survey(host, report, `sheet-tab-${tab}`, { settle: 1200 });
        }
        await click('.tabBtn[data-tab="sheet"]');
        await click(".character-stat-circle-button");
        await wait("!!document.querySelector('.alek-stat-modal-overlay .taxonomy-energy-canvas')", "stat wheel");
        await survey(host, report, "stat-wheel", { settle: 2000 });
        await evaluate("document.querySelector('.alek-stat-modal-overlay').__alekClose()");
        await host.delay(600);
        await key("Escape", "Escape", 27);
        await wait("!!document.querySelector('.joa-inventory-page-shell')&&!document.querySelector('.character-detail-open')", "back to Mevcudat");
        await click(".basic-tavern");
        await wait("!!document.querySelector('.tavern-stage')", "Tavern");
        await survey(host, report, "tavern", { settle: 2500 });
        await click(".tavern-joa-gate");
        await wait("!!document.querySelector('.joa-inventory-page-shell')", "Tavern returns");
        await survey(host, report, "mevcudat-after-tavern", { settle: 2000 });
        await click('[data-basic="vault"]');
        await wait("!!document.querySelector('.forgotten-vault')", "vault");
        await survey(host, report, "vault", { settle: 1200 });
        await key("Escape", "Escape", 27);
        await wait("!document.querySelector('.forgotten-vault')", "vault closed");
        await key("F1", "F1", 112);
        await wait("!!document.querySelector('.alek-cosmic-farewell')", "farewell");
        await survey(host, report, "farewell", { settle: 2000 });
        await key("Escape", "Escape", 27);
        await wait("!document.querySelector('.alek-cosmic-farewell')", "farewell cancelled");
        report.errors = await evaluate("window.__basicErrors");
        ok = !report.errors.length;
    } catch (error) {
        report.error = String(error.stack || error);
        try { await host.screenshot(path.join(out, `${label}-failure.png`)); } catch (_) {}
        console.error(report.error);
    } finally {
        report.exited = await host.close({ exitThroughFarewell: true }).catch(error => (report.closeError = String(error), false));
        report.ok = ok && report.exited;
        fs.writeFileSync(path.join(out, `${label}.json`), JSON.stringify(report, null, 2));
        console.log(`${report.ok ? "OK" : "FAILED"} ${path.join(out, label + ".json")} (fixture ${report.fixture})`);
        if (!report.ok) process.exitCode = 1;
    }
}
run();
