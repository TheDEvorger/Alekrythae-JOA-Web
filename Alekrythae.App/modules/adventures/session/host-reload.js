(function (root) {
    "use strict";
    // Core opens the .alek entry with NavigateToString, so this document lives at about:blank.
    // location.reload() there loads an empty about:blank page without the native bridge and the
    // window stays black. Core's alek.load re-reads the entry and rebuilds the application instead.
    const isEntry = (item) => item?.type === "file" && /\.alek$/i.test(String(item.name || ""));
    function chooseEntry(items, preferred) {
        const names = (Array.isArray(items) ? items : []).filter(isEntry).map((item) => String(item.name));
        const wanted = String(preferred || "").toLowerCase();
        return names.find((name) => name.toLowerCase() === wanted) || (names.length === 1 ? names[0] : "");
    }
    async function reload(port) {
        if (typeof port.load !== "function") return port.browserReload();
        const listing = await port.list("");
        const entry = listing?.ok ? chooseEntry(listing.items, port.entry()) : "";
        if (!entry) throw new Error("Uygulamanın .alek giriş dosyası bulunamadı.");
        // On success Core replaces this document and never answers the request.
        const result = await port.load(entry);
        throw new Error(`Uygulama yeniden açılamadı: ${result?.error || "bilinmeyen hata"}`);
    }
    root.AlekrythaeHostReload = Object.freeze({ chooseEntry, reload });
})(typeof window === "undefined" ? globalThis : window);
