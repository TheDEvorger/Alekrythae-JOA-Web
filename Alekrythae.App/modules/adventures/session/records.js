(function (root) {
    "use strict";
    function create(port) {
        const find = (id) => port.registry().adventures.find((item) => item.id === id);
        const requireOk = (result, message) => {
            if (!result?.ok) throw new Error(`${message}: ${result?.error || "bilinmeyen hata"}`);
        };
        function rename(id, rawName, owner) {
            return port.operations.run(
                async () => {
                    const record = find(id),
                        name = port.name(rawName);
                    if (!record) return false;
                    if (!name) throw new Error("Geçerli bir ad yaz.");
                    if (port.exists(name, id)) throw new Error("Bu macera adı veya klasör adı zaten kullanılıyor.");
                    const oldFolder = record.folder,
                        folder = port.folder(name),
                        oldBase = `Games/${oldFolder}/`,
                        next = { ...record, name, folder, updatedAt: new Date().toISOString() };
                    if (String(next.cover || "").startsWith(oldBase)) {
                        next.cover = `Games/${folder}/` + next.cover.slice(oldBase.length);
                    }
                    if (oldFolder !== folder) {
                        await port.store.flush(oldFolder);
                        requireOk(await port.move(oldFolder, folder), "Macera klasörü taşınamadı");
                    }
                    const registry = {
                        ...port.registry(),
                        adventures: port.registry().adventures.map((item) => (item.id === id ? next : item)),
                    };
                    try {
                        await port.writeRegistry(registry);
                    } catch (error) {
                        if (oldFolder !== folder) {
                            requireOk(await port.move(folder, oldFolder), "Macera klasörü geri taşınamadı");
                        }
                        throw error;
                    }
                    Object.assign(record, next);
                    port.registry().meta = registry.meta;
                    if (port.active()?.id === id) port.configure(record);
                    await port.store.forget(oldFolder);
                    if (oldFolder !== folder) await port.store.forget(folder);
                    port.show();
                    return true;
                },
                { owner },
            );
        }
        function remove(id, owner) {
            return port.operations.run(
                async () => {
                    const record = find(id);
                    if (!record) return false;
                    const wasActive = port.active()?.id === id;
                    requireOk(await port.delete(record.folder), "Macera silinemedi");
                    // Once deletion succeeds, never leave a writable runtime pointing at that folder,
                    // including when registry persistence or loading the fallback fails.
                    const registry = port.registry();
                    registry.adventures = registry.adventures.filter((item) => item.id !== id);
                    const fallback = registry.adventures[0] || null;
                    registry.activeId = wasActive ? "" : port.active()?.id || "";
                    if (wasActive) await port.reset();
                    await port.store.forget(record.folder);
                    await port.writeRegistry(registry);
                    if (wasActive && fallback) await port.load(fallback);
                    port.show();
                    port.notice(`${record.name} ve Games/${record.folder} klasörü silindi.`);
                    return true;
                },
                { owner },
            );
        }
        function add(draft, startTime, owner) {
            const record = { ...draft },
                time = { ...startTime };
            return port.operations.run(
                async () => {
                    if (!record.name || port.exists(record.name))
                        throw new Error("Bu macera adı veya klasör adı zaten kullanılıyor.");
                    await port.seed(record);
                    await port.initialize(record, time);
                    const registry = {
                        ...port.registry(),
                        activeId: port.active()?.id || record.id,
                        adventures: [...port.registry().adventures, record],
                    };
                    await port.writeRegistry(registry);
                    Object.assign(port.registry(), registry);
                    port.show(record.id);
                    return record;
                },
                { owner },
            );
        }
        function cover(id, folder, path, owner) {
            return port.operations.run(
                async () => {
                    const record = find(id);
                    if (!record || record.folder !== folder) return false;
                    const next = { ...record, cover: path, coverPolicy: "custom", updatedAt: new Date().toISOString() };
                    const registry = {
                        ...port.registry(),
                        adventures: port.registry().adventures.map((item) => (item.id === id ? next : item)),
                    };
                    await port.writeRegistry(registry);
                    Object.assign(record, next);
                    port.registry().meta = registry.meta;
                    port.show(id);
                    return true;
                },
                { owner },
            );
        }
        return Object.freeze({ rename, remove, add, cover });
    }
    root.AlekrythaeAdventureRecords = Object.freeze({ create });
})(typeof window === "undefined" ? globalThis : window);
