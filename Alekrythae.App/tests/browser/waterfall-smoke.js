(async function () {
    "use strict";
    const checks = [], errors = [], scenes = [];
    const assert = (ok, name) => { if (!ok) throw Error(name); checks.push(name); };
    const wait = async condition => {
        const end = performance.now() + 60000;
        while (!condition()) {
            if (performance.now() > end) throw Error("Waterfall preview timed out");
            await new Promise(resolve => setTimeout(resolve, 30));
        }
    };
    const capture = async name => {
        window.__nativePreviewResult = null;
        window.__nativePreviewRequest = { name, width: 1280, height: 800 };
        await wait(() => window.__nativePreviewResult?.name === name && window.__nativePreviewResult.ok);
    };
    window.addEventListener("error", e => errors.push(String(e.error?.stack || e.message)));
    let host;
    try {
        await wait(() => window.__ALEK_ORCHESTRATOR__?.status.phase === "running");
        host = document.createElement("section"); host.className = "joa-world-shell"; host.style.zIndex = 2147483647;
        host.innerHTML = '<header class="joa-topbar"><div class="joa-title"><strong>Şelale</strong><small></small></div></header>' +
            '<div class="joa-stage"><svg class="joa-vector-terrain"></svg><canvas class="joa-map-canvas"></canvas></div>';
        document.body.append(host);
        scenes.push(await window.__auditWaterfall(host, assert, capture));
        await window.__alekWriteJson("waterways-result.json", { ok: true, checks, errors, scenes });
    } catch (error) {
        await window.__alekWriteJson("waterways-result.json", { ok: false, checks, errors, scenes, error: String(error.stack || error) });
    } finally { host?.remove(); window.__alekAPI("app.exit", {}); }
})();
