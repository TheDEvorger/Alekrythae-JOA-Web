"use strict";
function reportBootFailure(error) {
    if (window.__ALEK_ORCHESTRATOR__) {
        window.__ALEK_ORCHESTRATOR__.status.phase = "failed";
        window.__ALEK_ORCHESTRATOR__.status.error = String(error?.message || error);
    }
    window.__ALEK_BOOT_ERROR__ = String(error?.message || error);
    console.error("AŁEK'RYŦHÆ Orkestratör çöktü:", error);
    try {
        window.Notice && window.Notice("🛑 Orkestratör hatası: " + (error?.message || error), 9000);
    } catch (_) {}
    try {
        const box = document.createElement("div");
        box.dataset.alekBootError = "true";
        box.style.cssText =
            "position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:#02060b;color:#a9dff4;font:14px/1.5 Consolas,monospace;padding:32px";
        const pre = document.createElement("pre");
        pre.style.cssText =
            "max-width:min(900px,90vw);white-space:pre-wrap;border:1px solid #24475a;background:#061019;padding:18px;border-radius:12px;box-shadow:0 0 28px rgba(39,151,205,.18)";
        pre.textContent = "Ałek’ryŧhæ başlatılamadı.\n\n" + String(error?.stack || error?.message || error);
        box.appendChild(pre);
        document.body.appendChild(box);
    } catch (_) {}
}
