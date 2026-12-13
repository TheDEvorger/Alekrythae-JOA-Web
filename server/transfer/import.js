"use strict";
// Import a .alekdata package into a table. Never merges into existing adventures: a
// clashing name/folder/id becomes a separate copy, and its Games/<folder>/ media paths
// are rewritten so the copy keeps its own pictures.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { openZip } = require("./zip");
const { FORMAT, MANIFEST } = require("./export");
const { splitRelative, normalizeFolder } = require("../storage/paths");
const { withDb, transaction, ensureGameSchema, setGameMeta, WEB_TABLES } = require("../storage/sqlite");
const registry = require("../storage/registry");

const MAX_ENTRIES = 50000;
const MAX_BYTES = 8 * 1024 ** 3;

function plan(zip) {
    const files = zip.entries.filter((entry) => !entry.name.endsWith("/"));
    if (files.length > MAX_ENTRIES) throw new Error("Pakette çok fazla dosya var.");
    const manifestEntry = files.find((entry) => entry.name === MANIFEST || entry.name.endsWith(`/${MANIFEST}`));
    const prefix = manifestEntry ? manifestEntry.name.slice(0, -MANIFEST.length) : "";
    const manifest = manifestEntry ? JSON.parse(zip.read(manifestEntry).toString("utf8")) : null;
    if (manifest && (manifest.format !== FORMAT || !(manifest.formatVersion >= 1 && manifest.formatVersion <= 2) || !Array.isArray(manifest.files)))
        throw new Error("Desteklenmeyen veri paketi biçimi.");
    const declared = new Map((manifest?.files || []).map((file) => [String(file.path).toLocaleLowerCase("en-US"), file]));
    const seen = new Set(),
        payload = [];
    let total = 0;
    for (const entry of files) {
        if (entry === manifestEntry) continue;
        if (!entry.name.startsWith(prefix)) throw new Error("Veri paketinde manifest dışı dosya var.");
        const relative = entry.name.slice(prefix.length),
            parts = splitRelative(relative);
        if (!parts || !["Data", "Games"].includes(parts[0])) throw new Error(`Güvenli olmayan veri yolu: ${relative}`);
        const key = relative.toLocaleLowerCase("en-US");
        if (seen.has(key)) throw new Error(`Yinelenen veri yolu: ${relative}`);
        seen.add(key);
        const expected = declared.get(key);
        if (manifest?.formatVersion >= 2 && !expected) throw new Error("Veri paketinde manifest dışı dosya var.");
        total += entry.size;
        if (total > MAX_BYTES) throw new Error("Veri paketi güvenli boyut sınırını aşıyor.");
        payload.push({ entry, parts, expected });
    }
    for (const key of declared.keys()) if (!seen.has(key)) throw new Error(`Veri paketinde dosya eksik: ${declared.get(key).path}`);
    return payload;
}

function extractAll(zip, payload, workspace) {
    for (const { entry, parts, expected } of payload) {
        const data = zip.read(entry);
        if (expected) {
            const sha = crypto.createHash("sha256").update(data).digest("hex");
            if (data.length !== Number(expected.size) || sha !== String(expected.sha256).toLowerCase())
                throw new Error(`Veri paketi bütünlük denetimi başarısız: ${expected.path}`);
        }
        const target = path.join(workspace, ...parts);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, data);
    }
}

function sourceAdventures(workspace) {
    const games = path.join(workspace, "Games");
    const folders = fs.existsSync(games)
        ? fs.readdirSync(games, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(games, e.name, "game.db"))).map((e) => e.name)
        : [];
    let records = [];
    const registryFile = path.join(workspace, "Data", "meggy.db");
    if (fs.existsSync(registryFile)) {
        const db = new DatabaseSync(registryFile, { readOnly: true });
        try {
            records = db.prepare("SELECT id, name, folder, cover, mode, cover_policy AS coverPolicy, created_at AS createdAt, updated_at AS updatedAt FROM adventures").all();
        } catch (_) {
            records = [];
        } finally {
            db.close();
        }
    }
    const byFolder = new Map(records.map((record) => [String(record.folder).toLocaleLowerCase("tr"), { ...record }]));
    const fallback = (folder) => ({ id: "", name: folder, cover: "", mode: "alekrytha", coverPolicy: "none" });
    // The directory name on disk is authoritative; the registry only supplies identity and cover.
    return folders.map((folder) => ({ ...(byFolder.get(folder.toLocaleLowerCase("tr")) || fallback(folder)), folder }));
}

function rewrite(value, pairs) {
    if (typeof value === "string") return pairs.reduce((text, [from, to]) => text.split(from).join(to), value);
    if (Array.isArray(value)) return value.map((item) => rewrite(item, pairs));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewrite(item, pairs)]));
    return value;
}

function relocate(file, from, to) {
    const encode = (folder) => encodeURIComponent(folder);
    const pairs = from === to ? [] : [[`Games/${from}/`, `Games/${to}/`], [`Games/${encode(from)}/`, `Games/${encode(to)}/`]];
    withDb(file, (db) => {
        ensureGameSchema(db);
        for (const table of WEB_TABLES) db.exec(`DROP TABLE IF EXISTS ${table}`);
        ensureGameSchema(db);
        transaction(db, () => {
            if (pairs.length)
                for (const row of db.prepare("SELECT document_key, json_text FROM documents").all())
                    db.prepare("UPDATE documents SET json_text = ? WHERE document_key = ?").run(JSON.stringify(rewrite(JSON.parse(row.json_text), pairs)), row.document_key);
            setGameMeta(db, "folder", to);
        });
    });
    return pairs;
}

function uniqueIdentity(record, taken) {
    const clash = (name, folder) => taken.names.has(name.toLocaleLowerCase("tr")) || taken.folders.has(folder.toLocaleLowerCase("tr"));
    const base = String(record.name || record.folder).slice(0, 90);
    let name = base,
        folder = normalizeFolder(base) || `Macera-${crypto.randomUUID().slice(0, 8)}`;
    for (let n = 2; clash(name, folder); n++) {
        name = `${base} · İçe Aktarılan ${n}`;
        folder = normalizeFolder(name);
    }
    const id = record.id && !taken.ids.has(record.id) ? record.id : `adventure_import_${crypto.randomUUID()}`;
    taken.names.add(name.toLocaleLowerCase("tr"));
    taken.folders.add(folder.toLocaleLowerCase("tr"));
    taken.ids.add(id);
    return { id, name, folder };
}

async function importPackage({ packageFile, tableDir, tableRoot, player }) {
    const workspace = path.join(tableDir, `.import-${crypto.randomUUID()}`);
    const zip = openZip(packageFile);
    try {
        const payload = plan(zip);
        extractAll(zip, payload, workspace);
        const sources = sourceAdventures(workspace);
        if (!sources.length) throw new Error("Pakette içe aktarılacak macera yok. Eski biçimli kayıtları önce Core ile içe aktarıp yeni bir .alekdata alın.");
        const current = registry.readRegistry(tableRoot, player.id);
        const adventures = [...current.data.adventures];
        const taken = {
            names: new Set(adventures.map((a) => a.name.toLocaleLowerCase("tr"))),
            folders: new Set(adventures.map((a) => a.folder.toLocaleLowerCase("tr"))),
            ids: new Set(adventures.map((a) => a.id)),
        };
        for (const source of sources) {
            const identity = uniqueIdentity(source, taken);
            const destination = path.join(tableRoot, "Games", identity.folder);
            fs.mkdirSync(path.dirname(destination), { recursive: true });
            fs.renameSync(path.join(workspace, "Games", source.folder), destination);
            const pairs = relocate(path.join(destination, "game.db"), source.folder, identity.folder);
            const now = new Date().toISOString();
            adventures.push({
                ...identity, cover: rewrite(String(source.cover || ""), pairs), mode: registry.normalizeMode(source.mode),
                coverPolicy: String(source.coverPolicy || "none"), createdAt: String(source.createdAt || now), updatedAt: now,
            });
        }
        const saved = await registry.writeRegistry(tableRoot, {
            playerId: player.id, isMaster: true, baseRev: current.rev, data: { activeId: current.data.activeId, adventures },
        });
        if (!saved.ok) throw new Error(saved.error || "Macera listesi güncellenemedi.");
        return { ok: true, importedAdventures: sources.length, games: sources.length, files: payload.length };
    } finally {
        zip.close();
        fs.rmSync(workspace, { recursive: true, force: true });
    }
}

module.exports = { importPackage };
