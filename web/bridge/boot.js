(function (root) {
    "use strict";
    // Starts the application the way Core did: bridge first, then the generated
    // Alekrythae.alek entry as a module script. Sources come from one bundle request.
    const config = root.__JOA_WEB__;

    function showFailure(message) {
        const box = document.querySelector("[data-joa-loading]") || document.body.appendChild(document.createElement("div"));
        box.className = "joa-web-loading joa-web-loading-error";
        box.textContent = message;
    }

    async function boot() {
        let response;
        try {
            response = await fetch(`${config.base}bundle`, { credentials: "same-origin", cache: "no-cache" });
        } catch (_) {
            return showFailure("Sunucuya ulaşılamadı. Bağlantını kontrol edip sayfayı yenile.");
        }
        if (response.status === 401) return root.location.replace(`/?masa=${encodeURIComponent(config.tableId)}`);
        if (!response.ok) return showFailure(`Uygulama paketi alınamadı (${response.status}).`);
        const bundle = await response.json();
        root.JoaAppFiles.install(bundle.files);
        root.JoaLive.start();
        root.JoaTablePanel?.mount();
        document.querySelector("[data-joa-loading]")?.remove();
        const script = document.createElement("script");
        script.type = "module";
        script.textContent = `${root.JoaAssetHost.toWeb(bundle.files["Alekrythae.alek"])}\n//# sourceURL=${root.JoaAssetHost.base}Alekrythae.alek\n`;
        document.body.appendChild(script);
    }

    // A lost session or an unreachable host locks the page (multiplayer/connection-lock.js).
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
    else void boot();
})(window);
