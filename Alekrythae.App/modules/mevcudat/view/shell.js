(function (root) {
    "use strict";
    const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[ch]);
    const icons = {
        gpu: '<rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 1v4m6-4v4M9 19v4m6-4v4M1 9h4m-4 6h4m14-6h4m-4 6h4"/>',
        vault: '<path d="M4 8h16v13H4zM3 3h18v5H3zM9 12h6m-3-2v4"/>',
        export: '<path d="M12 16V2m-5 5 5-5 5 5M4 14v7h16v-7"/>',
        import: '<path d="M12 2v14m-5-5 5 5 5-5M4 14v7h16v-7"/>',
        chronicle: '<path d="M6 2h9l4 4v16H5V2zm8 0v5h5M8 11h8m-8 4h8m-8 4h5"/>',
    };
    const icon = key => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4">${icons[key]}</svg>`;
    function mount(c, info) {
        const transfer = root.__ALEK_ITEM_TRANSFER_TARGET__, targetMode = !!transfer?.active;
        const overlay = document.createElement("section");
        overlay.className = "joa-world-shell joa-inventory-page-shell";
        overlay.classList.toggle("joa-item-transfer-target-mode", targetMode); overlay.tabIndex = 0;
        const action = (key, label, cls = "") => `<button type="button" class="basic-tool ${cls}" data-basic="${key}" title="${label}"
            aria-label="${label}">${icon(key)}<span>${key === "chronicle" ? "MD" : label}</span></button>`;
        overlay.innerHTML = `<header class="joa-topbar">
            <div class="joa-brand"><button type="button" class="basic-portal" title="Maceralar" aria-label="Maceralar">
                <img src="https://alek-assets.local/Assets/Bluemoon.png" alt=""></button>
                <span><strong>AŁEK’RYŦHÆ</strong><small>${escapeHtml(info.name)}</small></span></div>
            <div class="joa-title"><strong>${targetMode ? "Eşya Hedefi" : "Yaşayan Mevcudat"}</strong>
                <small class="basic-current-time">${escapeHtml(info.gameTime || "Kartlar ve alt kümeler")}</small></div>
            <div class="joa-clock basic-actions">${action("chronicle", "Maceranın akışı · MD")}${action("export", "Dışarı aktar")}
                ${action("import", "İçeri aktar")}${action("vault", "Mahzen")}${action("gpu", "Grafikler", "basic-gpu")}
                <button type="button" class="basic-tavern" title="Tavern konuşmalarına geç" aria-label="Tavern konuşmalarına geç"
                    ${targetMode ? "disabled" : ""}><img src="https://alek-assets.local/Assets/meggy.png" alt=""><span>Tavern</span></button>
            </div></header>
            <main class="joa-inventory-page-stage"><section class="joa-inventory-page-surface">
                <header><div><small>MEVCUDAT</small><strong>${escapeHtml(transfer?.title || "Kartlar ve Alt Kümeler")}</strong></div>
                    <div class="basic-view-controls"><output class="basic-zoom-value" aria-label="Yakınlık">100%</output>
                    <button type="button" class="basic-home" title="Konumu ve yakınlığı sıfırla">⌖ Başlangıca dön</button></div></header>
                <div class="joa-inventory-help"><span>${targetMode ? escapeHtml(transfer.instruction || "Hedef kartı seç · Esc: iptal") :
                    "Sol tık: kağıt · Sağ tık: alt küme · Ctrl + tık: seç · Sürükle: taşı · Orta tuş: gezin · Tekerlek: yakınlaştır"}</span>
                    <span class="basic-key-hints">K: karakter · M: mekân · C: taşıt · G: seyahat grubu · T: vakit · F1: Mavi Ay ile çıkış</span>
                    <button type="button" class="basic-help">? Kısayollar</button></div>
                <div class="joa-inventory-tree" tabindex="0"></div>
            </section></main>`;
        overlay.querySelector(".basic-help").onclick = () => root.__alekOpenShortcutHelp?.();
        overlay.querySelector(".basic-tavern").onclick = () => c.bridge.openMeggyTavern?.();
        overlay.querySelector(".basic-portal").onclick = () => c.bridge.openAdventureManager?.();
        overlay.querySelector(".basic-home").onclick = () => {
            c.inventoryPanX = c.inventoryPanY = 0; c.inventoryZoom = 1; c.applyInventoryPan();
        };
        for (const [key, method] of Object.entries({ vault: "showForgottenVault", export: "exportData", import: "importData", chronicle: "openChronicle" }))
            overlay.querySelector(`[data-basic="${key}"]`).onclick = () => c.bridge[method]?.();
        document.body.appendChild(overlay); c.overlay = overlay;
    }
    root.AlekrythaeMevcudatShell = Object.freeze({ mount, escapeHtml });
})(window);
