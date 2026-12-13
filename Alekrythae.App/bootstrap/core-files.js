"use strict";
function createCoreFiles() {
    const APP_BASE = "https://alek-assets.local/Alekrythae.App/";
    // Core'un yetkilendirdiği paket kökü dışına çıkmadan oku. about:blank
    // üzerindeki WebView2 sanal-host isteği başarısız olsa da köprü çalışır.
    const resourcePath = (path) => {
        if (
            typeof path !== "string" ||
            !/^[A-Za-z0-9_./-]+$/.test(path) ||
            path.startsWith("/") ||
            path.split("/").some((part) => !part || part === "." || part === "..")
        )
            throw new Error(`Geçersiz uygulama dosya yolu: ${path}`);
        return `Alekrythae.App/${path}`;
    };
    const withTimeout = (promise, label, timeoutMs = 8000) =>
        new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`${label}: yanıt süresi aşıldı`)), timeoutMs);
            Promise.resolve(promise).then(
                (value) => {
                    clearTimeout(timer);
                    resolve(value);
                },
                (error) => {
                    clearTimeout(timer);
                    reject(error);
                },
            );
        });
    const readLocalText = async (path) => {
        const relative = resourcePath(path);
        const read =
            typeof window.__alekReadText === "function"
                ? () => window.__alekReadText(relative)
                : typeof window.__alekAPI === "function"
                  ? () => window.__alekAPI("fs.readText", { path: relative })
                  : null;
        if (!read) return { ok: false, error: "bridge_unavailable" };
        try {
            const result = await withTimeout(read(), relative);
            return result?.ok === true && typeof result.content === "string"
                ? result
                : { ok: false, error: result?.error || "invalid_bridge_response" };
        } catch (error) {
            return { ok: false, error: String(error?.message || error) };
        }
    };

    return { APP_BASE, resourcePath, withTimeout, readLocalText };
}
