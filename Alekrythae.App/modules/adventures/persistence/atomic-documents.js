(function installAtomicDocumentStore(root) {
    "use strict";

    const JOURNAL_KEY = "joa_committed_documents_v1";
    const clone = value => JSON.parse(JSON.stringify(value));
    const validKey = key => /^[a-zA-Z0-9_.-]{1,80}$/.test(key) && key !== JOURNAL_KEY;

    function create({read, write, onDeferred = () => {}, prepareBatch = null}) {
        const sessions = new Map();

        function session(folder) {
            if (typeof folder !== "string" || !folder.trim()) throw new Error("Macera klasörü belirtilmedi.");
            if (!sessions.has(folder)) {
                sessions.set(folder, {queue: Promise.resolve(), loaded: false, pending: new Map()});
            }
            return sessions.get(folder);
        }

        function enqueue(folder, action) {
            const state = session(folder);
            const result = state.queue.then(() => action(state));
            state.queue = result.catch(() => {});
            return result;
        }

        async function rawWrite(folder, key, data) {
            const result = await write(folder, key, clone(data));
            if (!result?.ok) throw new Error(result?.error || `Kayıt yazılamadı: ${key}`);
        }

        async function load(folder, state) {
            if (state.loaded) return;
            const result = await read(folder, JOURNAL_KEY);
            if (!result?.ok) throw new Error(result?.error || "Kayıt işlem günlüğü okunamadı.");
            if (result.exists) {
                const journal = result.data;
                const recovered = new Map();
                if (journal?.schemaVersion !== 1 || !Array.isArray(journal.documents)) {
                    throw new Error("Desteklenmeyen kayıt işlem günlüğü.");
                }
                for (const document of journal.documents) {
                    if (!validKey(document?.key) || recovered.has(document.key)) {
                        throw new Error("Geçersiz kayıt işlem günlüğü.");
                    }
                    recovered.set(document.key, clone(document.data));
                }
                state.pending = recovered;
            }
            state.loaded = true;
        }

        async function project(folder, state) {
            if (!state.pending.size) return true;
            try {
                for (const [key, data] of state.pending) await rawWrite(folder, key, data);
                await rawWrite(folder, JOURNAL_KEY, {schemaVersion: 1, documents: []});
                state.pending.clear();
                return true;
            } catch (error) {
                // The journal is already committed. Readers use it until projection succeeds.
                try { onDeferred({folder, error}); } catch (_) { /* Reporting cannot undo a commit. */ }
                return false;
            }
        }

        function checkedDocuments(documents) {
            const frozen = clone(documents);
            if (!Array.isArray(frozen)) throw new Error("Geçersiz belge listesi.");
            const keys = new Set();
            for (const document of frozen) {
                if (!validKey(document?.key) || keys.has(document.key) || document.data === undefined) {
                    throw new Error("Geçersiz veya yinelenen belge anahtarı.");
                }
                keys.add(document.key);
            }
            return frozen;
        }

        function writeBatch(folder, documents, metadata = {}) {
            const frozen = checkedDocuments(documents), frozenMetadata = clone(metadata);
            return enqueue(folder, async state => {
                await load(folder, state);
                const batch = prepareBatch ? checkedDocuments(await prepareBatch({
                    documents: clone(frozen), metadata: clone(frozenMetadata), folder,
                    read: key => state.pending.has(key)
                        ? Promise.resolve({ok: true, exists: true, data: clone(state.pending.get(key))})
                        : read(folder, key)
                })) : frozen;
                if (!batch.length) return {ok: true, projected: await project(folder, state)};
                if (batch.length === 1 && !state.pending.size) {
                    await rawWrite(folder, batch[0].key, batch[0].data);
                    return {ok: true, projected: true};
                }
                const pending = new Map(state.pending);
                for (const {key, data} of batch) pending.set(key, data);
                const journal = {
                    schemaVersion: 1,
                    committedAt: new Date().toISOString(),
                    documents: Array.from(pending, ([key, data]) => ({key, data}))
                };
                // This single SQLite document is the commit point for every changed domain.
                await rawWrite(folder, JOURNAL_KEY, journal);
                state.pending = pending;
                return {ok: true, projected: await project(folder, state)};
            });
        }

        return Object.freeze({
            writeBatch,
            write: (folder, key, data, metadata) => writeBatch(folder, [{key, data}], metadata),
            read: (folder, key) => enqueue(folder, async state => {
                await load(folder, state);
                if (state.pending.has(key)) {
                    return {ok: true, exists: true, data: clone(state.pending.get(key))};
                }
                return read(folder, key);
            }),
            flush: folder => enqueue(folder, async state => {
                await load(folder, state);
                return project(folder, state);
            }),
            forget: folder => enqueue(folder, state => {
                state.loaded = false;
                state.pending.clear();
            })
        });
    }

    root.AlekrythaeDocumentStore = Object.freeze({create, journalKey: JOURNAL_KEY});
})(typeof window === "object" ? window : globalThis);
