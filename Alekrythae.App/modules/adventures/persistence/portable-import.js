(function (root) {
    "use strict";
    const clone = value => JSON.parse(JSON.stringify(value));
    function safePath(raw) {
        const path = String(raw || "").replace(/\\/g, "/");
        if (!/^(Data|Games)\//.test(path) || path.split("/").some(part => !part || part === "." || part === ".." ||
            /[<>:"|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part)))
            throw new Error(`Güvenli olmayan veri yolu: ${path}`);
        return path;
    }
    function validatePaths(files) {
        if (!Array.isArray(files) || !files.length || files.length > 50000) throw new Error("Geçersiz veri dosyası listesi.");
        const seen = new Set();
        for (const item of files) {
            const path = safePath(item.path), key = path.toLocaleLowerCase("en-US");
            if (seen.has(key)) throw new Error(`Yinelenen veri yolu: ${path}`);
            if (!Number.isSafeInteger(item.size) || item.size < 0 || !/^[a-f\d]{64}$/i.test(item.sha256 || ""))
                throw new Error(`Geçersiz veri dosyası: ${path}`);
            seen.add(key); item.path = path;
        }
    }
    function remap(value, replacements) {
        if (typeof value === "string") {
            for (const [from, to] of replacements) {
                if (value.startsWith(from)) return to + value.slice(from.length);
                const url = "https://alek-assets.local/";
                if (value.startsWith(url + from)) return url + to + value.slice(url.length + from.length);
            }
            return value;
        }
        if (Array.isArray(value)) return value.map(item => remap(item, replacements));
        if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, remap(item, replacements)]));
        return value;
    }
    async function restore(data, port) {
        validatePaths(data.files);
        const folders = [...new Set(data.files.filter(item => /^Games\/[^/]+\/game\.db$/i.test(item.path)).map(item => item.path.split("/")[1]))];
        if (!folders.length) throw new Error("Bu eski Data/meggy.db kasası yerel içe aktarıcı gerektiriyor. Güncel Core ile açarak içeri aktar.");
        const registry = clone(await port.registry()), created = [], records = [];
        await port.backup();
        try {
            for (const oldFolder of folders) {
                const id = port.id(), folder = `Import_${id}`;
                const original = (Array.isArray(data.adventures) ? data.adventures : []).find(record => record?.folder === oldFolder);
                const name = `${String(original?.name || oldFolder)} · İçe Aktarılan`;
                // Fresh destinations only; Data/meggy.db and all existing adventure files stay intact.
                if (await port.exists(folder)) throw new Error("İçe aktarım klasörü zaten var; yeniden dene.");
                created.push(folder);
                const prefix = `Games/${oldFolder}/`, destination = `Games/${folder}/`;
                const media = data.files.filter(item => item.path.startsWith("Data/") && !/\.(db|db-wal|db-shm)$/i.test(item.path));
                const gameFiles = data.files.filter(item => item.path.startsWith(prefix));
                const files = [...gameFiles, ...media].sort((a, b) => /(?:-wal|-shm)$/.test(a.path) - /(?:-wal|-shm)$/.test(b.path));
                for (const file of files) {
                    const target = file.path.startsWith(prefix) ? destination + file.path.slice(prefix.length) : destination + "ImportedData/" + file.path.slice(5);
                    await port.write(target, file);
                }
                const replacements = [[prefix, destination], ["Data/", destination + "ImportedData/"]];
                const keys = ["story", "characters", "locations", "groups", "mounts", "forgotten", "special", "lore", "reverie", "chronicle"];
                const index = await port.read(folder, "chronicle");
                if (!index.ok) throw new Error(index.error || "İçe aktarılan kronoloji okunamadı.");
                if (index.exists && (index.data?.schemaVersion !== 1 || !Number.isSafeInteger(index.data.pages) ||
                    index.data.pages < 0 || index.data.pages > 1000000)) throw new Error("İçe aktarılan kronoloji dizini geçersiz.");
                if (index.exists) for (let number = 1; number <= Number(index.data.pages || 0); number++) keys.push(`chronicle_${String(number).padStart(8, "0")}`);
                for (const key of keys) {
                    const document = await port.read(folder, key);
                    if (!document.ok) throw new Error(document.error || "İçe aktarılan belge okunamadı.");
                    if (key.startsWith("chronicle_") && !document.exists) throw new Error("İçe aktarılan kronoloji sayfası eksik.");
                    if (document.exists) await port.document(folder, key, remap(document.data, replacements));
                }
                records.push({ ...original, id, folder, name, cover: remap(original?.cover || "", replacements),
                    mode: original?.mode || "alekrytha", coverPolicy: original?.coverPolicy || "none", createdAt: new Date().toISOString() });
            }
            registry.adventures = [...(registry.adventures || []), ...records]; registry.activeId = records[0].id;
            await port.commit(registry);
        } catch (error) {
            for (const folder of created) await port.remove(folder).catch(() => {});
            throw error;
        }
        return { importedAdventures: records.length };
    }
    root.AlekrythaePortableImport = Object.freeze({ validatePaths, restore, remap });
})(typeof window === "undefined" ? globalThis : window);
