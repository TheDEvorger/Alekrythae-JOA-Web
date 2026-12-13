"use strict";
function createAppWorkers(manifest, files, moduleUrl) {
    const allowed = new Set([...(manifest.preloads || []), ...manifest.modules]);
    const bundles = new Map();
    const read = async (path) => {
        const local = await files.readLocalText(path);
        if (local.ok) return local.content;
        return files.withTimeout(
            (async () => {
                const response = await fetch(moduleUrl(path));
                if (!response.ok) throw new Error(`Worker source unavailable: ${path}`);
                return response.text();
            })(),
            path,
        );
    };
    return async function createWorker(paths, { name = "alek-worker" } = {}) {
        if (typeof Worker !== "function" || typeof URL.createObjectURL !== "function")
            throw new Error("Workers are unavailable in this environment");
        if (!Array.isArray(paths) || !paths.length || paths.some((path) => !allowed.has(path)))
            throw new Error("Worker sources must belong to the loaded application manifest");
        const key = JSON.stringify(paths);
        if (!bundles.has(key)) {
            const pending = Promise.all(paths.map(read)).then(
                (sources) => "globalThis.window = globalThis;\n" + sources.join("\n;\n"),
            );
            bundles.set(key, pending);
            pending.catch(() => bundles.delete(key));
        }
        const source = await bundles.get(key);
        const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
        try {
            return new Worker(url, { name });
        } finally {
            URL.revokeObjectURL(url);
        }
    };
}
