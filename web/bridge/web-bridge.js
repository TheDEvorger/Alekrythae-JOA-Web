(function (root) {
    "use strict";
    // Browser replacement for Alekrythae Core's injected bridge (Bridge/client.js): the same
    // window.__alek* functions and operation names, served by the table's web server.
    const T = root.JoaTransport,
        A = root.JoaAssetHost,
        M = root.JoaMediaPicker,
        X = root.JoaTransfers;

    // Revision bookkeeping for shared documents. "base" is the server revision the running
    // application's memory was loaded from; writes carry it so the server can merge. "stored"
    // is that revision's content (read-only), so a live update can tell what really changed.
    const revisions = (() => {
        const base = new Map(),
            latest = new Map(),
            stored = new Map();
        const id = (folder, key) => `${folder}\u0000${key}`;
        let registryBase = 0;
        return Object.freeze({
            base: (folder, key) => base.get(id(folder, key)) || 0,
            setBase: (folder, key, rev) => base.set(id(folder, key), Number(rev) || 0),
            stored: (folder, key) => stored.get(id(folder, key)),
            setStored: (folder, key, data) => stored.set(id(folder, key), data),
            latest: (folder, key) => latest.get(id(folder, key)) || 0,
            seen: (folder, key, rev) => latest.set(id(folder, key), Math.max(Number(rev) || 0, latest.get(id(folder, key)) || 0)),
            registryBase: () => registryBase,
            setRegistryBase: (rev) => (registryBase = Number(rev) || 0),
        });
    })();

    // Application sources from the one-request bundle (installed by boot.js).
    const appFiles = new Map();
    const emit = (name, detail) => root.dispatchEvent(new CustomEvent(name, { detail }));

    async function writeBatch(folder, documents, metadata = {}) {
        const outgoing = (Array.isArray(documents) ? documents : []).map((doc) => ({
            key: doc?.key,
            data: A.dataToCanonical(doc?.data),
            baseRev: revisions.base(folder, doc?.key),
        }));
        const result = await T.rpc("db.game.writeBatch", { folder, documents: outgoing, metadata: A.dataToCanonical(metadata) });
        if (!result?.ok) return result;
        const merged = Object.keys(result.merged || {});
        for (const [key, rev] of Object.entries(result.revs || {})) revisions.seen(folder, key, rev);
        // A merged document differs from memory: keep the old base until it is applied.
        for (const [index, doc] of outgoing.entries()) {
            if (merged.includes(doc.key)) continue;
            revisions.setBase(folder, doc.key, result.revs?.[doc.key]);
            revisions.setStored(folder, doc.key, documents[index]?.data);
        }
        if (merged.length) emit("joa:documents-merged", { folder, keys: merged });
        // Table permissions: a first character becomes this player's; refused edits come back undone.
        if (result.claimed) emit("joa:character-claimed", { folder, id: result.claimed });
        if (result.refused) emit("joa:changes-refused", { folder, keys: merged });
        return { ok: true, folder, revs: result.revs, merged };
    }

    async function readGame(payload) {
        const result = await T.rpc("db.game.read", { folder: payload.folder, key: payload.key });
        if (!result?.ok) return result;
        revisions.seen(payload.folder, payload.key, result.rev);
        const read = result.exists ? { ...result, data: A.dataToWeb(result.data) } : result;
        if (payload.track) {
            revisions.setBase(payload.folder, payload.key, result.rev);
            if (read.exists) revisions.setStored(payload.folder, payload.key, read.data);
        }
        return read;
    }

    // Changed documents for a live update, in one request (no base is moved here).
    async function readGames(payload) {
        const result = await T.rpc("db.game.readBatch", { folder: payload.folder, keys: payload.keys });
        if (!result?.ok) return result;
        const documents = result.documents.map((doc) => {
            revisions.seen(payload.folder, doc.key, doc.rev);
            return doc.exists ? { ...doc, data: A.dataToWeb(doc.data) } : doc;
        });
        return { ok: true, folder: result.folder, documents };
    }

    async function readText(path) {
        if (appFiles.has(path)) return { ok: true, content: A.toWeb(appFiles.get(path)) };
        const result = await T.rpc("fs.readText", { path });
        return result?.ok ? { ...result, content: A.toWeb(result.content) } : result;
    }

    function writeBinary(path, base64) {
        if (!base64) return Promise.resolve({ ok: false, error: "empty_data" });
        const binary = atob(String(base64));
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
        return T.upload(path, bytes);
    }

    function leaveTable() {
        root.location.assign(`/?ayrildi=${encodeURIComponent(T.config.tableId)}`);
        return { ok: true };
    }

    const unsupported = () => ({ ok: false, error: "unsupported_on_web" });
    const LOCAL = {
        "app.exit": leaveTable,
        "alek.load": () => (root.location.reload(), new Promise(() => {})),
        pickExternalMedia: (p) => M.choose(p),
        probeExternalMedia: (p) => M.probe(p.path),
        listGraphicsAdapters: unsupported,
        setGraphicsPreference: unsupported,
        getGraphicsPreference: unsupported,
        openWindowsGraphicsSettings: unsupported,
        "data.export": () => X.exportData(),
        "data.import": () => X.importData(),
        "fs.readText": (p) => readText(String(p.path || "")),
        "fs.writeBinary": (p) => writeBinary(String(p.path || ""), p.base64),
        "db.game.read": readGame,
        "db.game.readBatch": readGames,
        "db.game.write": (p) => writeBatch(p.folder, [{ key: p.key, data: p.data }], {}),
        "db.game.writeBatch": (p) => writeBatch(p.folder, p.documents, p.metadata),
    };

    async function remote(op, payload) {
        if (op === "fs.writeText") payload = { ...payload, content: A.toCanonical(payload.content) };
        if (op === "fs.writeJson") payload = { ...payload, data: A.dataToCanonical(payload.data) };
        if (op === "db.registry.write") payload = { data: A.dataToCanonical(payload.data), baseRev: revisions.registryBase() };
        const result = await T.rpc(op, payload);
        if (!result?.ok) return result;
        if (op === "fs.readJson") return { ...result, data: A.dataToWeb(result.data) };
        if (op === "db.registry.read") {
            revisions.setRegistryBase(result.rev);
            return { ...result, data: A.dataToWeb(result.data) };
        }
        if (op === "db.registry.write") {
            if (result.merged) emit("joa:registry-merged", { rev: result.rev });
            else revisions.setRegistryBase(result.rev);
        }
        return result;
    }

    root.__alekAPI = async function (op, payload) {
        const name = String(op || "");
        const body = payload && typeof payload === "object" ? payload : {};
        try {
            return await (LOCAL[name] ? LOCAL[name](body) : remote(name, body));
        } catch (error) {
            console.error("[joa] köprü işlemi başarısız:", name, error);
            return { ok: false, error: String(error?.message || error), op: name };
        }
    };

    const api = root.__alekAPI;
    Object.assign(root, {
        __alekReadText: (p) => api("fs.readText", { path: p }),
        __alekWriteText: (p, c) => api("fs.writeText", { path: p, content: c }),
        __alekReadJson: (p) => api("fs.readJson", { path: p }),
        __alekWriteJson: (p, d) => api("fs.writeJson", { path: p, data: d }),
        __alekList: (p) => api("fs.list", { path: p || "" }),
        __alekExists: (p) => api("fs.exists", { path: p }),
        __alekMkdir: (p) => api("fs.mkdir", { path: p }),
        __alekDelete: (p) => api("fs.delete", { path: p }),
        __alekMove: (source, destination) => api("fs.move", { source, destination }),
        __alekDeleteTree: (p) => api("fs.deleteTree", { path: p }),
        __alekWriteBinary: (p, b64) => api("fs.writeBinary", { path: p, base64: b64 }),
        __alekRegistryRead: () => api("db.registry.read", {}),
        __alekRegistryWrite: (data) => api("db.registry.write", { data }),
        __alekGameEnsure: (folder, mode) => api("db.game.ensure", { folder, mode }),
        __alekGameRead: (folder, key, options) => api("db.game.read", { folder, key, track: !!options?.track }),
        __alekGameWrite: (folder, key, data) => api("db.game.write", { folder, key, data }),
        __alekGameWriteBatch: (folder, documents, metadata) => api("db.game.writeBatch", { folder, documents, metadata }),
        __alekGameHasDocument: (folder, key) => api("db.game.hasDocument", { folder, key }),
        __alekGameDelete: (folder) => api("db.game.delete", { folder }),
        __alekGameRename: (oldFolder, newFolder) => api("db.game.rename", { oldFolder, newFolder }),
        __alekDataExport: () => api("data.export", {}),
        __alekDataImport: () => api("data.import", {}),
        __alekPickExternalMedia: (options) => api("pickExternalMedia", options || {}),
        __alekProbeExternalMedia: (path) => api("probeExternalMedia", { path }),
        __alekExternalMediaUrl: (path) => M.url(path),
        __alekMediaLinkMode: "portable-copy",
        __alekNativeLog: (message) => console.info("[joa]", message),
        __alekReveal: () => false,
    });

    // Core's small per-entry memory file (lore dictionary settings) becomes browser storage.
    const MEMORY_KEY = `joa.memory.${T.config.tableId}`;
    try {
        root.__alekStorage = JSON.parse(root.localStorage.getItem(MEMORY_KEY) || "null");
    } catch (_) {
        root.__alekStorage = null;
    }
    root.__alekSave = (json) => {
        try {
            root.localStorage.setItem(MEMORY_KEY, String(json));
            return true;
        } catch (_) {
            return false;
        }
    };

    if (typeof root.Notice !== "function") {
        root.alert = root.Notice = (message) => {
            const box = document.createElement("div");
            box.className = "joa-web-notice";
            box.textContent = String(message);
            document.body.appendChild(box);
            setTimeout(() => box.remove(), 4000);
        };
    }

    root.JoaRevisions = revisions;
    root.JoaAppFiles = Object.freeze({
        install(files) {
            for (const [path, text] of Object.entries(files || {})) appFiles.set(path, text);
        },
        get: (path) => appFiles.get(path),
    });
    root.__ALEK_WEB__ = Object.freeze({ tableId: T.config.tableId, player: T.config.player });
})(window);
