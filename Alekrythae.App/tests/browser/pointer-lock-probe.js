(async function () {
    const checks = [], errors = [], metrics = {};
    const wait = async fn => { const end = performance.now() + 60000;
        while (!fn()) { if (performance.now() > end) throw Error("probe timeout");
            await new Promise(r => setTimeout(r, 20)); } };
    try {
        await wait(() => window.__ALEK_ORCHESTRATOR__?.status.phase === "running");
        const target = document.createElement("canvas");
        Object.assign(target.style, { position: "fixed", inset: "0", width: "100vw", height: "100vh", zIndex: "2147483647" });
        document.body.append(target); target.tabIndex = 0; target.focus();
        metrics.document = { url: document.URL, focus: document.hasFocus(), connected: target.isConnected,
            ownsDocument: target.ownerDocument === document, documentRoot: target.getRootNode() === document };
        let done = false;
        target.addEventListener("pointerdown", async () => {
            try { await target.requestPointerLock(); metrics.pointerLock = !!document.pointerLockElement; }
            catch (e) { metrics.error = { name: e.name, message: e.message }; }
            done = true;
        }, { once: true });
        await window.__povMouse("mousePressed", 400, 300, "right", 2);
        await window.__povMouse("mouseReleased", 400, 300, "right", 0);
        await wait(() => done);
        document.exitPointerLock?.();
        checks.push("actual generated root document pointer-lock compatibility measured");
        await window.__alekWriteJson("pov-result.json", { ok: true, checks, errors, metrics });
    } catch (e) { await window.__alekWriteJson("pov-result.json", { ok: false, checks, errors, metrics, error: String(e.stack) }); }
    finally { window.__alekAPI("app.exit", {}); }
})();
