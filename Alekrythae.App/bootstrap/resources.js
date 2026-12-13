"use strict";
function createAppResources(manifest, files, status) {
    const { APP_BASE, resourcePath, readLocalText } = files;
    // WebView2, aynı sanal URL altındaki eski JavaScript/CSS dosyalarını önbellekten
    // döndürebilir. Mimari revizyonu sorguya ekleyerek .alek ile görev modüllerinin
    // daima aynı sürümden yüklenmesini garanti ederiz.
    // Core R4 aynı .alek yolu açıkken var olan WebView'i yeniden kullanır. Ayrıca
    // sanal-host yanıtları oturumlar arasında önbellekte kalabilir. Salt mimari
    // revizyon bu iki durumda yeterli değildir; her gerçek açılışa benzersiz bir
    // modül URL'si vererek disk/in-memory cache'i kesin olarak atlarız.
    const bootRevision = `${manifest.architectureRevision}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    window.__ALEK_LOADED_BUILD__ = {
        architectureRevision: manifest.architectureRevision,
        bootRevision,
        entry: manifest.entry,
    };
    const moduleUrl = (path) => {
        resourcePath(path);
        const separator = String(path).includes("?") ? "&" : "?";
        return `${APP_BASE}${path}${separator}alek_revision=${encodeURIComponent(bootRevision)}`;
    };
    const resourceFailure = (label, path, local, error) =>
        new Error(
            `${label}: ${resourcePath(path)}\nYerel okuma: ${local.error || "unknown"}; ` +
                `adres yüklemesi: ${error?.message || error}.\nZIP'in tamamını bir klasöre çıkarın. ` +
                "Alekrythae.alek ile Alekrythae.App klasörü yan yana olmalıdır. " +
                "Açmak için Alekrythae.alek dosyasını Ałek’ryŧhæ Core v2.0.0 ile açın.",
        );
    const loadScriptUrl = (src) =>
        new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = moduleUrl(src);
            script.async = false;
            script.dataset.alekModule = src;
            let executionError = null;
            const onError = (event) => {
                if (event.filename === script.src) executionError = event.error || new Error(event.message);
            };
            const cleanup = () => {
                clearTimeout(timer);
                window.removeEventListener("error", onError);
            };
            const timer = setTimeout(() => {
                cleanup();
                script.remove();
                reject(new Error("kod isteği zaman aşımı"));
            }, 8000);
            script.onload = () => {
                cleanup();
                if (executionError) reject(executionError);
                else resolve(src);
            };
            script.onerror = () => {
                cleanup();
                script.remove();
                reject(new Error(`Kod parçası yüklenemedi: ${src}`));
            };
            window.addEventListener("error", onError);
            document.head.appendChild(script);
        });
    const loadScript = async (src) => {
        const local = await readLocalText(src);
        if (local.ok) {
            const script = document.createElement("script"),
                url = moduleUrl(src);
            let executionError = null;
            const onError = (event) => {
                if (event.filename === url) executionError = event.error || new Error(event.message);
            };
            script.dataset.alekModule = src;
            script.dataset.alekTransport = "core-file";
            script.textContent = local.content + `\n//# sourceURL=${url}\n`;
            window.addEventListener("error", onError);
            try {
                document.head.appendChild(script);
            } finally {
                window.removeEventListener("error", onError);
            }
            if (executionError) throw executionError;
        } else {
            try {
                await loadScriptUrl(src);
            } catch (error) {
                throw resourceFailure("Kod parçası açılamadı", src, local, error);
            }
        }
        status.loadedResources.push({ path: src, transport: local.ok ? "core-file" : "virtual-host", kind: "script" });
        return src;
    };
    const loadStyleUrl = (href) =>
        new Promise((resolve, reject) => {
            const link = document.createElement("link");
            link.rel = "stylesheet";
            link.href = moduleUrl(href);
            link.dataset.alekStyle = href;
            const timer = setTimeout(() => {
                link.remove();
                reject(new Error("stil isteği zaman aşımı"));
            }, 8000);
            link.onload = () => {
                clearTimeout(timer);
                resolve(href);
            };
            link.onerror = () => {
                clearTimeout(timer);
                link.remove();
                reject(new Error(`Stil yüklenemedi: ${href}`));
            };
            document.head.appendChild(link);
        });
    const rebaseStyle = (text, href) => {
        const absolute = (value) =>
            /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value) ? value : new URL(value, moduleUrl(href)).href;
        return text
            .replace(
                /url\(\s*(?:"([^"\\]*(?:\\.[^"\\]*)*)"|'([^'\\]*(?:\\.[^'\\]*)*)'|([^)]*?))\s*\)/gi,
                (match, double, single, bare) => {
                    const value = (double ?? single ?? bare).trim();
                    return value ? `url(${JSON.stringify(absolute(value))})` : match;
                },
            )
            .replace(
                /(@import\s+)(["'])([^"']+)\2/gi,
                (_match, prefix, _quote, value) => prefix + JSON.stringify(absolute(value)),
            );
    };
    const loadStyle = async (href) => {
        const local = await readLocalText(href);
        if (local.ok) {
            const style = document.createElement("style");
            style.dataset.alekStyle = href;
            style.dataset.alekTransport = "core-file";
            style.textContent = rebaseStyle(local.content, href);
            document.head.appendChild(style);
        } else {
            try {
                await loadStyleUrl(href);
            } catch (error) {
                throw resourceFailure("Stil dosyası açılamadı", href, local, error);
            }
        }
        status.loadedResources.push({ path: href, transport: local.ok ? "core-file" : "virtual-host", kind: "style" });
        return href;
    };

    return { loadScript, loadStyle, moduleUrl };
}
