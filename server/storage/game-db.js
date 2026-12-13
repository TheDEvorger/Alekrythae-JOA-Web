"use strict";
// One adventure = Games/<folder>/game.db with Core's documents table. The web host adds
// numbered revisions so concurrent writers can be merged against the copy they started from.
const fs = require("node:fs");
const path = require("node:path");
const { withDb, transaction, ensureGameSchema, setGameMeta } = require("./sqlite");
const { normalizeFolder, validDocumentKey } = require("./paths");

const REVISIONS_KEPT = 64;
const JOURNAL_KEY = "joa_committed_documents_v1";
const recovered = new Set();

function gameFolder(tableRoot, folder) {
    const safe = normalizeFolder(folder);
    return safe ? { folder: safe, dir: path.join(tableRoot, "Games", safe), file: path.join(tableRoot, "Games", safe, "game.db") } : null;
}

function rawDocument(db, key) {
    return db.prepare("SELECT json_text FROM documents WHERE document_key = ?").get(key)?.json_text;
}

function insertRevision(db, key, rev, json, author) {
    db.prepare("INSERT INTO web_revisions(document_key, rev, json_text, saved_utc, author) VALUES(?, ?, ?, ?, ?)")
        .run(key, rev, json, new Date().toISOString(), String(author || ""));
    db.prepare("DELETE FROM web_revisions WHERE document_key = ? AND rev <= ?").run(key, rev - REVISIONS_KEPT);
}

// Documents written by Core have no revision yet: they become revision 1 when first seen.
function head(db, key) {
    const rev = db.prepare("SELECT max(rev) AS rev FROM web_revisions WHERE document_key = ?").get(key)?.rev;
    if (rev) return Number(rev);
    const json = rawDocument(db, key);
    if (json === undefined) return 0;
    insertRevision(db, key, 1, json, "");
    return 1;
}

function revisionAt(db, key, rev) {
    const json = db.prepare("SELECT json_text FROM web_revisions WHERE document_key = ? AND rev = ?").get(key, rev)?.json_text;
    return json === undefined ? undefined : JSON.parse(json);
}

// A Core crash can leave committed-but-unprojected documents in the journal. Project them once.
function recoverJournal(db, file) {
    if (recovered.has(file)) return;
    recovered.add(file);
    const json = rawDocument(db, JOURNAL_KEY);
    if (!json) return;
    const journal = JSON.parse(json);
    if (journal?.schemaVersion !== 1 || !Array.isArray(journal.documents) || !journal.documents.length) return;
    transaction(db, () => {
        writeDocuments(db, journal.documents.filter((doc) => validDocumentKey(doc?.key) && doc.key !== JOURNAL_KEY)
            .map((doc) => ({ key: doc.key, json: JSON.stringify(doc.data) })), "core-journal");
        writeDocuments(db, [{ key: JOURNAL_KEY, json: JSON.stringify({ schemaVersion: 1, documents: [] }) }], "core-journal");
    });
}

function prepare(db, file) {
    ensureGameSchema(db);
    recoverJournal(db, file);
}

// Caller owns the transaction. Unchanged documents keep their revision.
function writeDocuments(db, documents, author) {
    const revs = {};
    const now = new Date().toISOString();
    for (const { key, json } of documents) {
        const current = head(db, key);
        if (rawDocument(db, key) === json) {
            revs[key] = current;
            continue;
        }
        db.prepare(
            `INSERT INTO documents(document_key, json_text, schema_version, updated_utc) VALUES(?, ?, 1, ?)
             ON CONFLICT(document_key) DO UPDATE SET json_text = excluded.json_text, updated_utc = excluded.updated_utc`,
        ).run(key, json, now);
        insertRevision(db, key, current + 1, json, author);
        revs[key] = current + 1;
    }
    return revs;
}

function readDocument(target, key) {
    if (!fs.existsSync(target.file)) return { ok: true, exists: false, rev: 0 };
    return withDb(target.file, (db) => {
        prepare(db, target.file);
        const json = rawDocument(db, key);
        if (json === undefined) return { ok: true, exists: false, rev: 0 };
        return { ok: true, exists: true, folder: target.folder, key, data: JSON.parse(json), rev: head(db, key) };
    });
}

// Several documents in one request, for live updates. Callers hold the adventure's write
// lock, so the set is consistent: no commit lands between two of its documents.
function readDocuments(target, keys) {
    if (!fs.existsSync(target.file)) return { ok: true, folder: target.folder, documents: keys.map((key) => ({ key, exists: false, rev: 0 })) };
    return withDb(target.file, (db) => {
        prepare(db, target.file);
        const documents = keys.map((key) => {
            const json = rawDocument(db, key);
            return json === undefined ? { key, exists: false, rev: 0 } : { key, exists: true, data: JSON.parse(json), rev: head(db, key) };
        });
        return { ok: true, folder: target.folder, documents };
    });
}

function hasDocument(target, key) {
    if (!fs.existsSync(target.file)) return { ok: true, exists: false };
    return withDb(target.file, (db) => {
        ensureGameSchema(db);
        return { ok: true, exists: rawDocument(db, key) !== undefined, folder: target.folder, key };
    });
}

const MEDIA_FOLDERS = ["Adventure", "Characters", "Locations", "Lore", "Map", "Reverie", "Audio", "Music", "Ambiance", "Effects", "Backgrounds", "Events"];

function ensureGame(tableRoot, productRoot, folder, mode) {
    const target = gameFolder(tableRoot, folder);
    if (!target) return { ok: false, error: "invalid_adventure_folder" };
    for (const name of ["", ...MEDIA_FOLDERS]) fs.mkdirSync(path.join(target.dir, "Media", name), { recursive: true });
    const created = !fs.existsSync(target.file);
    const template = path.join(productRoot, "Templates", "Alekrytha", "game.db");
    if (created && mode === "alekrytha" && fs.existsSync(template)) fs.copyFileSync(template, target.file, fs.constants.COPYFILE_EXCL);
    withDb(target.file, (db) => {
        ensureGameSchema(db);
        setGameMeta(db, "mode", mode);
        setGameMeta(db, "folder", target.folder);
    });
    return { ok: true, created, folder: target.folder, path: `Games/${target.folder}/game.db` };
}

module.exports = { gameFolder, prepare, head, revisionAt, writeDocuments, readDocument, readDocuments, hasDocument, ensureGame, JOURNAL_KEY };
