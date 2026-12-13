"use strict";
// Data/meggy.db adventure registry, shared by everyone at the table. The list of
// adventures is merged like a document; the selected adventure belongs to each player.
const fs = require("node:fs");
const path = require("node:path");
const { withDb, transaction, ensureRegistrySchema } = require("./sqlite");
const { normalizeFolder } = require("./paths");
const { ABSENT, merge3, equal } = require("../sync/merge");
const { exclusive } = require("../sync/batch");

const MODES = new Set(["alekrytha", "real_world", "other_realm"]);
const REVISIONS_KEPT = 64;
function sameAdventures(a, b) {
    const byId = new Map(b.map((item) => [item.id, item]));
    return a.length === b.length && a.every((item) => equal(item, byId.get(item.id)));
}
const registryFile = (tableRoot) => path.join(tableRoot, "Data", "meggy.db");
const normalizeMode = (mode) => (MODES.has(mode) ? mode : "alekrytha");

function rows(db) {
    return db.prepare(
        "SELECT id, name, folder, cover, mode, cover_policy, created_at, updated_at FROM adventures ORDER BY created_at COLLATE NOCASE, name COLLATE NOCASE",
    ).all().map((row) => ({
        id: row.id, name: row.name, folder: row.folder, cover: row.cover, mode: row.mode,
        coverPolicy: row.cover_policy, createdAt: row.created_at, updatedAt: row.updated_at,
    }));
}

function head(db) {
    const rev = db.prepare("SELECT max(rev) AS rev FROM web_registry_revisions").get()?.rev;
    if (rev) return Number(rev);
    db.prepare("INSERT INTO web_registry_revisions(rev, json_text, saved_utc) VALUES(1, ?, ?)")
        .run(JSON.stringify(rows(db)), new Date().toISOString());
    return 1;
}

const stateValue = (db, key) => db.prepare("SELECT value FROM app_state WHERE key = ?").get(key)?.value || "";
const setState = (db, key, value) =>
    db.prepare("INSERT INTO app_state(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);

function readRegistry(tableRoot, playerId) {
    return withDb(registryFile(tableRoot), (db) => {
        ensureRegistrySchema(db);
        const adventures = rows(db);
        const remembered = stateValue(db, `active_adventure_id:${playerId}`);
        const activeId = adventures.some((item) => item.id === remembered) ? remembered : stateValue(db, "active_adventure_id");
        return {
            ok: true,
            rev: head(db),
            data: { meta: { schemaVersion: 2, app: "Alekrythae Adventure Registry", storage: "portable-sqlite" }, activeId, adventures },
        };
    });
}

function validate(list) {
    if (!Array.isArray(list)) return { error: "invalid_adventure_list" };
    const ids = new Set(),
        folders = new Set(),
        out = [];
    const now = new Date().toISOString();
    for (const item of list) {
        if (!item || typeof item !== "object" || Array.isArray(item)) return { error: "invalid_adventure_record" };
        const id = String(item.id ?? "").trim(),
            name = String(item.name ?? "").trim(),
            folder = normalizeFolder(item.folder);
        if (!id || id.length > 160) return { error: "invalid_adventure_id" };
        if (!name || name.length > 120) return { error: "invalid_adventure_name" };
        if (!folder) return { error: "invalid_adventure_folder" };
        const folderKey = folder.toLocaleLowerCase("tr");
        if (ids.has(id) || folders.has(folderKey)) return { error: "duplicate_adventure" };
        ids.add(id);
        folders.add(folderKey);
        out.push({
            id, name, folder, cover: String(item.cover ?? ""), mode: normalizeMode(item.mode),
            coverPolicy: String(item.coverPolicy || "none"), createdAt: String(item.createdAt || now), updatedAt: String(item.updatedAt || now),
        });
    }
    return { list: out };
}

// Only the game master changes the shared adventure list.
function writeRegistry(tableRoot, { playerId, isMaster, data, baseRev }) {
    const file = registryFile(tableRoot);
    return exclusive(file, () =>
        withDb(file, (db) => {
            ensureRegistrySchema(db);
            const incoming = validate(data?.adventures);
            if (incoming.error) return { ok: false, error: incoming.error };
            const current = rows(db),
                rev = head(db);
            let next = incoming.list;
            if (Number(baseRev) !== rev) {
                const json = db.prepare("SELECT json_text FROM web_registry_revisions WHERE rev = ?").get(Number(baseRev) || 0)?.json_text;
                next = merge3(json ? JSON.parse(json) : ABSENT, current, incoming.list, { preferOurs: !json });
            }
            // Players only choose which adventure they have open; the list itself is the master's.
            if (!isMaster) next = current;
            const checked = validate(next);
            if (checked.error) return { ok: false, error: checked.error };
            next = checked.list;
            const requested = String(data?.activeId || "");
            const activeId = next.some((item) => item.id === requested) ? requested : next[0]?.id || "";
            const changed = !sameAdventures(next, current);
            const saved = transaction(db, () => {
                if (changed) {
                    db.exec("DELETE FROM adventures");
                    const insert = db.prepare(
                        "INSERT INTO adventures(id, name, folder, cover, mode, cover_policy, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?)",
                    );
                    for (const item of next)
                        insert.run(item.id, item.name, item.folder, item.cover, item.mode, item.coverPolicy, item.createdAt, item.updatedAt);
                    db.prepare("INSERT INTO web_registry_revisions(rev, json_text, saved_utc) VALUES(?, ?, ?)")
                        .run(rev + 1, JSON.stringify(rows(db)), new Date().toISOString());
                    db.prepare("DELETE FROM web_registry_revisions WHERE rev <= ?").run(rev + 1 - REVISIONS_KEPT);
                }
                setState(db, `active_adventure_id:${playerId}`, activeId);
                setState(db, "active_adventure_id", activeId);
                return changed ? rev + 1 : rev;
            });
            const stored = rows(db);
            return { ok: true, rev: saved, changed, merged: sameAdventures(stored, incoming.list) ? null : stored };
        }),
    );
}

const registryExists = (tableRoot) => fs.existsSync(registryFile(tableRoot));
module.exports = { readRegistry, writeRegistry, registryExists, registryFile, normalizeMode };
