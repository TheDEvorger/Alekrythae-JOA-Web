"use strict";
async function startApplication(embeddedManifest) {
    const files = createCoreFiles();
    const { withTimeout } = files;
    const manifest = await resolveAppManifest(embeddedManifest, files);
    if (manifest.runtime?.engine === "unity")
        throw new Error(
            "Bu .alek uygulaması Unity ile açılır. Unity başlatmasını destekleyen Alekrythae Core güncellemesini kurun.",
        );
    const { modules, status, eventBus, api } = createAppLifecycle(manifest);
    const { loadScript, loadStyle, moduleUrl } = createAppResources(manifest, files, status);
    api.createWorker = createAppWorkers(manifest, files, moduleUrl);
    const waitFor = (predicate, timeoutMs = 30000) =>
        new Promise((resolve, reject) => {
            const started = Date.now();
            const tick = () => {
                try {
                    if (predicate()) return resolve(true);
                } catch (_) {}
                if (Date.now() - started > timeoutMs) return reject(new Error("Uygulama hazırlık süresi aşıldı"));
                setTimeout(tick, 40);
            };
            tick();
        });

    for (const style of manifest.styles) await loadStyle(style);

    // Renderer, Legacy arayüz kurulmadan önce hazırlanır. Böylece açılışın ilk
    // karesinde dahi 240 ayrı DOM/compositor katmanı oluşturulmaz.
    for (const src of manifest.preloads || []) await loadScript(src);

    // Eski çalışan ürün önce ayrı bir uyumluluk modülü olarak açılır.
    // Böylece özellik kaybetmeden parça parça yeni mimariye taşınabilir.
    await loadScript(manifest.modules[0]);
    // A script's load event does not await its asynchronous initialization.
    // Wait for the actual database, UI and bridge setup before starting modules.
    if (window.__ALEK_LEGACY_BOOT_PROMISE__) {
        const legacy = await withTimeout(window.__ALEK_LEGACY_BOOT_PROMISE__, "Ana uygulama açılışı", 30000);
        if (legacy?.ok !== true) throw legacy?.error || new Error("Ana uygulama başlatılamadı.");
    }
    await waitFor(() => window.__ALEK_LEGACY_READY__ === true && window.__ALEK_LEGACY_BRIDGE__);

    // Legacy katmanın bütün inline sözleşmeleri kurulduktan sonra yalnızca son,
    // kanonik karakter arayüzü uygulanır. Böylece CSS sırası tesadüfe kalmaz.
    for (const style of manifest.postStyles || []) await loadStyle(style);

    // Yeni görev modülleri bundan sonra .alek tarafından sırayla çağrılır.
    for (const src of manifest.modules.slice(1)) await loadScript(src);
    const ordered = [...modules.values()].sort((a, b) => a.order - b.order);
    for (const module of ordered) await api.startModule(module.id);
    if (status.failedModules.length) {
        const failures = status.failedModules.map(({ id, error }) => `${id}: ${error}`).join("\n");
        throw new Error(`Uygulama modülleri başlatılamadı:\n${failures}`);
    }

    status.phase = "running";
    status.readyAt = Date.now();
    eventBus.emit("app:ready", { manifest, status });
    window.addEventListener(
        "beforeunload",
        () => {
            void api.stopAll();
        },
        { once: true },
    );
    console.info("Ałek’ryŧhæ orkestrası hazır", api.listModules());
}
