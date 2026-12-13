(function installRemoteDocumentStore(root) {
    "use strict";
    // Shared-table storage. The web server commits each batch atomically, merges it with
    // concurrent writers and appends the chronicle inside the same lock, so this store
    // keeps no local journal. It offers the same surface as AlekrythaeDocumentStore.
    const clone = (value) => JSON.parse(JSON.stringify(value));
    const validKey = (key) => /^[a-zA-Z0-9_.-]{1,80}$/.test(key) && key !== "joa_committed_documents_v1";

    function checked(documents) {
        const frozen = clone(documents);
        if (!Array.isArray(frozen) || !frozen.length) throw new Error("Geçersiz belge listesi.");
        const keys = new Set();
        for (const document of frozen) {
            if (!validKey(document?.key) || keys.has(document.key) || document.data === undefined)
                throw new Error("Geçersiz veya yinelenen belge anahtarı.");
            keys.add(document.key);
        }
        return frozen;
    }

    function create({ read, writeBatch }) {
        if (typeof read !== "function" || typeof writeBatch !== "function") throw new Error("Masa deposu bağlantısı eksik.");
        async function commit(folder, documents, metadata = {}) {
            if (typeof folder !== "string" || !folder.trim()) throw new Error("Macera klasörü belirtilmedi.");
            const result = await writeBatch(folder, checked(documents), clone(metadata || {}));
            if (!result?.ok) throw new Error(result?.message || result?.error || "Kayıt masaya yazılamadı.");
            return { ok: true, projected: true, revs: result.revs || {} };
        }
        return Object.freeze({
            writeBatch: commit,
            write: (folder, key, data, metadata) => commit(folder, [{ key, data }], metadata),
            read: (folder, key, options) => read(folder, key, options),
            flush: async () => true,
            forget: async () => undefined,
        });
    }

    root.AlekrythaeRemoteDocumentStore = Object.freeze({ create });
})(typeof window === "object" ? window : globalThis);
