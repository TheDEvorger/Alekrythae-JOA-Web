"use strict";
// SQLite access with the same pragmas and schemas as Alekrythae Core, so a table's
// game.db and Data/meggy.db stay readable by the desktop host and its importer.
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const GAME_SCHEMA = `
CREATE TABLE IF NOT EXISTS documents (
    document_key TEXT PRIMARY KEY,
    json_text TEXT NOT NULL CHECK(json_valid(json_text)),
    schema_version INTEGER NOT NULL DEFAULT 1,
    updated_utc TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS document_history (
    history_id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_key TEXT NOT NULL,
    json_text TEXT NOT NULL CHECK(json_valid(json_text)),
    saved_utc TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_document_history_key_id ON document_history(document_key, history_id DESC);
CREATE TABLE IF NOT EXISTS game_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS web_revisions (
    document_key TEXT NOT NULL,
    rev INTEGER NOT NULL,
    json_text TEXT NOT NULL,
    saved_utc TEXT NOT NULL,
    author TEXT NOT NULL DEFAULT '',
    PRIMARY KEY(document_key, rev)
);
CREATE TABLE IF NOT EXISTS web_owners (
    character_id TEXT PRIMARY KEY,
    player_id TEXT NOT NULL,
    assigned_utc TEXT NOT NULL
);`;

const REGISTRY_SCHEMA = `
CREATE TABLE IF NOT EXISTS adventures (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    folder TEXT NOT NULL COLLATE NOCASE UNIQUE,
    cover TEXT NOT NULL DEFAULT '',
    mode TEXT NOT NULL CHECK(mode IN ('alekrytha','real_world','other_realm')),
    cover_policy TEXT NOT NULL DEFAULT 'none',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS web_registry_revisions (
    rev INTEGER PRIMARY KEY,
    json_text TEXT NOT NULL,
    saved_utc TEXT NOT NULL
);`;

// Web-only tables are dropped from exported snapshots; Core never reads them. Character
// owners name this table's players, so they never travel to another table either.
const WEB_TABLES = ["web_revisions", "web_registry_revisions", "web_owners"];

function open(file, { create = true } = {}) {
    if (create) fs.mkdirSync(path.dirname(file), { recursive: true });
    else if (!fs.existsSync(file)) throw Object.assign(new Error("not_found"), { code: "not_found" });
    const db = new DatabaseSync(file);
    try {
        db.exec(
            "PRAGMA trusted_schema = OFF; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;" +
                " PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;",
        );
        return db;
    } catch (error) {
        db.close();
        throw error;
    }
}

function withDb(file, fn, options) {
    const db = open(file, options);
    let result;
    try {
        result = fn(db);
    } catch (error) {
        db.close();
        throw error;
    }
    if (result && typeof result.then === "function")
        return result.finally(() => db.close());
    db.close();
    return result;
}

function transaction(db, fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
        const result = fn();
        db.exec("COMMIT");
        return result;
    } catch (error) {
        try {
            db.exec("ROLLBACK");
        } catch (_) {
            /* The original error explains the failure. */
        }
        throw error;
    }
}

const ensureGameSchema = (db) => db.exec(GAME_SCHEMA);
const ensureRegistrySchema = (db) => db.exec(REGISTRY_SCHEMA);

function setGameMeta(db, key, value) {
    db.prepare(
        "INSERT INTO game_meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(key, String(value));
}

module.exports = { open, withDb, transaction, ensureGameSchema, ensureRegistrySchema, setGameMeta, WEB_TABLES };
