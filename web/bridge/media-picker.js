(function (root) {
    "use strict";
    // Core's pickExternalMedia returned absolute Windows paths that the application then
    // copied into the adventure's Media folder. In the browser the chosen files stay local
    // until that copy: each gets a stable pseudo path that resolves to an object URL.
    const PREFIX = "C:\\__joa_web_upload__\\";
    const uploads = new Map();
    const idOf = (path) => /__joa_web_upload__[\\/]([A-Za-z0-9-]{8,64})[\\/]/.exec(String(path || ""))?.[1] || "";

    function register(file) {
        const id = root.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
        uploads.set(id, { file, url: URL.createObjectURL(file) });
        return { path: `${PREFIX}${id}\\${file.name}`, name: file.name, size: file.size };
    }

    function chooseFiles({ accept = "", multiple = false } = {}) {
        return new Promise((resolve) => {
            const input = document.createElement("input");
            input.type = "file";
            input.multiple = !!multiple;
            input.accept = accept;
            input.style.display = "none";
            let settled = false;
            const finish = (files) => {
                if (settled) return;
                settled = true;
                input.remove();
                resolve(files);
            };
            input.addEventListener("change", () => finish([...(input.files || [])]));
            input.addEventListener("cancel", () => finish([]));
            document.body.appendChild(input);
            input.click();
        });
    }

    async function choose(options = {}) {
        const extensions = Array.isArray(options.extensions) ? options.extensions : [];
        const accept = extensions.map((ext) => `.${String(ext).replace(/^\./, "")}`).join(",");
        const files = await chooseFiles({ accept, multiple: options.multiple });
        if (!files.length) return { ok: true, cancelled: true, files: [] };
        return { ok: true, files: files.map(register) };
    }

    function probe(path) {
        const entry = uploads.get(idOf(path));
        return entry ? { ok: true, exists: true, file: { name: entry.file.name, size: entry.file.size } } : { ok: true, exists: false };
    }

    const url = (path) => uploads.get(idOf(path))?.url || "";

    root.JoaMediaPicker = Object.freeze({ choose, chooseFiles, probe, url, isUpload: (path) => !!idOf(path) });
    // Read by the application's external media URL helper (legacy-app.js).
    root.__ALEK_WEB_MEDIA_URL__ = (path) => url(path);
})(window);
