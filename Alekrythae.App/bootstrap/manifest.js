"use strict";
async function resolveAppManifest(embeddedManifest, files) {
    const { APP_BASE, readLocalText, withTimeout } = files;
    const validManifest = (value) =>
        value && value.id === embeddedManifest.id && Array.isArray(value.modules) && Array.isArray(value.styles);
    let manifest = validManifest(window.__ALEK_EXTERNAL_MANIFEST__)
        ? { ...embeddedManifest, ...window.__ALEK_EXTERNAL_MANIFEST__ }
        : embeddedManifest;
    const localManifest = await readLocalText("manifest.json");
    if (localManifest.ok) {
        const external = JSON.parse(localManifest.content);
        if (!validManifest(external)) throw new Error("Alekrythae.App/manifest.json geçersiz.");
        manifest = { ...embeddedManifest, ...external };
    }
    if (manifest === embeddedManifest) {
        try {
            const response = await withTimeout(
                fetch(`${APP_BASE}manifest.json?alek_manifest=${Date.now().toString(36)}`, { cache: "no-store" }),
                "Uygulama manifesti",
            );
            const external = response.ok ? await withTimeout(response.json(), "Uygulama manifesti") : null;
            if (validManifest(external)) manifest = { ...embeddedManifest, ...external };
        } catch (error) {
            console.warn("[Alek] Harici manifest okunamadı; gömülü v1.0.0 manifest kullanılıyor.", error);
        }
    }

    return manifest;
}
