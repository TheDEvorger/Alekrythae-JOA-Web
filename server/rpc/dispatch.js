"use strict";
// Bridge operations requested by a browser at a table. Operation names and response
// shapes follow Alekrythae Core so the application code runs unchanged.
const fs = require("node:fs");
const files = require("../storage/files");
const games = require("../storage/game-db");
const registry = require("../storage/registry");
const { commitBatch, exclusive } = require("../sync/batch");
const { normalizeFolder, validDocumentKey } = require("../storage/paths");
const { publicPlayer } = require("../sync/hub");
const { cleanName } = require("../tables/tables");
const { withDb, ensureGameSchema, setGameMeta } = require("../storage/sqlite");
const { keepPlayerUi, withPlayerUi } = require("../sync/volatile");

const owners = require("../storage/owners");
const { playerFileError } = require("../storage/player-files");

const MASTER_ONLY = new Set(["db.game.delete", "db.game.rename", "fs.deleteTree", "fs.move", "mp.table.rotateInvite", "mp.player.resetPassword"]);
const masterOnly = { ok: false, error: "master_only", message: "Bu işlemi yalnız masanın Anlatıcısı yapabilir." };
// Bytes a player's file write would store, for the size limits (storage/player-files.js).
const WRITE_BYTES = {
    "fs.writeText": (p) => Buffer.byteLength(String(p.content ?? ""), "utf8"),
    "fs.writeJson": (p) => Buffer.byteLength(JSON.stringify(p.data ?? {}, null, 2), "utf8"),
    "fs.writeBinary": (p) => Math.floor((String(p.base64 || "").length * 3) / 4),
};

function gameRequest(ctx, payload) {
    const target = games.gameFolder(ctx.roots.tableRoot, payload?.folder);
    if (!target) return { error: { ok: false, error: "invalid_adventure_folder" } };
    if (payload?.key !== undefined && !validDocumentKey(payload.key)) return { error: { ok: false, error: "invalid_document_key" } };
    return { target };
}

async function writeDocuments(ctx, payload, documents) {
    const { target, error } = gameRequest(ctx, payload);
    if (error) return error;
    // Each player keeps their own view state of the shared story.
    for (const doc of Array.isArray(documents) ? documents : []) if (doc?.key === "story") keepPlayerUi(ctx.roots.playerRoot, target.folder, doc.data);
    const result = await commitBatch({
        target, documents, metadata: payload.metadata || {}, chronicle: ctx.chronicle, author: ctx.player.id,
        access: { role: ctx.player.role, playerId: ctx.player.id },
    });
    if (result.ok && result.changed.length)
        ctx.hub.broadcast(ctx.table.id, "docs", {
            folder: target.folder, origin: ctx.clientId, by: ctx.player.name,
            changes: result.changed.map((key) => ({ key, rev: result.revs[key] })),
        });
    if (result.ok && result.claimed) ctx.hub.broadcast(ctx.table.id, "owners", { folder: target.folder, owners: owners.listOwners(target) });
    return result;
}

// Live updates read every changed document in one round trip (it matters through a tunnel).
async function readDocuments(ctx, payload) {
    const { target, error } = gameRequest(ctx, payload);
    if (error) return error;
    const keys = [...new Set(Array.isArray(payload.keys) ? payload.keys : [])];
    if (!keys.length || keys.length > 32 || !keys.every((key) => validDocumentKey(key) && key !== games.JOURNAL_KEY))
        return { ok: false, error: "invalid_document_key" };
    const result = await exclusive(target.file, () => games.readDocuments(target, keys));
    const withUi = (doc) => (doc.exists && doc.key === "story" ? { ...doc, data: withPlayerUi(ctx.roots.playerRoot, target.folder, doc.data) } : doc);
    return { ...result, documents: result.documents.map(withUi) };
}

function readOwners(ctx, payload) {
    const { target, error } = gameRequest(ctx, payload);
    return error || { ok: true, folder: target.folder, owners: owners.listOwners(target) };
}

// Master: give an unowned character to a table member (or take it as their own); a player
// may only hand their own character back. Characters a player owns never change hands here.
async function assignCharacter(ctx, payload) {
    const { target, error } = gameRequest(ctx, payload);
    if (error) return error;
    const playerId = String(payload?.playerId || "");
    if (playerId && !ctx.table.players[playerId]) return { ok: false, error: "unknown_player" };
    const result = await exclusive(target.file, () =>
        owners.assignOwner(target, { characterId: payload?.characterId, playerId, actor: ctx.player }));
    if (result.ok) ctx.hub.broadcast(ctx.table.id, "owners", { folder: target.folder, owners: result.owners });
    return result.ok ? { ...result, folder: target.folder } : result;
}

function roster(ctx) {
    const master = ctx.player.role === "master";
    const players = ctx.tables.roster(ctx.table).map((player) => (master ? player : { ...player, needsPassword: undefined }));
    return { ok: true, players };
}

function resetPassword(ctx, payload) {
    const result = ctx.tables.resetPassword(ctx.table, String(payload?.playerId || ""));
    if (result.ok) ctx.hub.disconnectPlayer(ctx.table.id, String(payload.playerId));
    return result;
}

// Only the master opens new adventures; anyone may open an existing one.
function ensureAdventure(ctx, payload) {
    const target = games.gameFolder(ctx.roots.tableRoot, normalizeFolder(payload?.folder));
    if (target && !fs.existsSync(target.file) && ctx.player.role !== "master") return masterOnly;
    return games.ensureGame(ctx.roots.tableRoot, ctx.config.productRoot, normalizeFolder(payload?.folder), registry.normalizeMode(payload?.mode));
}

async function removeGame(ctx, payload) {
    const target = games.gameFolder(ctx.roots.tableRoot, payload?.folder);
    if (!target) return { ok: false, error: "invalid_adventure_folder" };
    return exclusive(target.file, () => {
        if (!fs.existsSync(target.dir)) return { ok: true, deleted: false };
        fs.rmSync(target.dir, { recursive: true, force: true });
        ctx.hub.broadcast(ctx.table.id, "adventures", { kind: "removed", folder: target.folder, origin: ctx.clientId });
        return { ok: true, deleted: true };
    });
}

async function renameGame(ctx, payload) {
    const from = games.gameFolder(ctx.roots.tableRoot, payload?.oldFolder),
        to = games.gameFolder(ctx.roots.tableRoot, payload?.newFolder);
    if (!from || !to) return { ok: false, error: "invalid_adventure_folder" };
    return exclusive(from.file, () => exclusive(to.file, () => {
        if (!fs.existsSync(from.dir)) return { ok: false, error: "not_found" };
        if (fs.existsSync(to.dir)) return { ok: false, error: "destination_exists" };
        fs.renameSync(from.dir, to.dir);
        if (fs.existsSync(to.file)) withDb(to.file, (db) => (ensureGameSchema(db), setGameMeta(db, "folder", to.folder)));
        ctx.hub.broadcast(ctx.table.id, "adventures", { kind: "renamed", folder: from.folder, to: to.folder, origin: ctx.clientId });
        return { ok: true, folder: to.folder };
    }));
}

async function writeRegistry(ctx, payload) {
    const result = await registry.writeRegistry(ctx.roots.tableRoot, {
        playerId: ctx.player.id, isMaster: ctx.player.role === "master", data: payload?.data, baseRev: payload?.baseRev,
    });
    if (result.ok && result.changed) ctx.hub.broadcast(ctx.table.id, "registry", { rev: result.rev, origin: ctx.clientId, by: ctx.player.name });
    return result;
}

function tableInfo(ctx) {
    const master = ctx.player.role === "master";
    return {
        ok: true,
        table: { ...ctx.tables.publicInfo(ctx.table), ...(master ? { invite: ctx.table.invite } : {}) },
        me: publicPlayer(ctx.player),
        players: Object.values(ctx.table.players).map(publicPlayer),
        ...ctx.addresses(),
    };
}

function renamePlayer(ctx, payload) {
    const name = cleanName(payload?.name, "");
    if (!name) return { ok: false, error: "invalid_name" };
    const taken = Object.values(ctx.table.players).some((p) => p.id !== ctx.player.id && p.name.toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr"));
    if (taken) return { ok: false, error: "name_taken" };
    ctx.player.name = name;
    ctx.tables.save(ctx.table);
    ctx.hub.rename(ctx.table.id, ctx.player);
    return { ok: true, me: publicPlayer(ctx.player) };
}

const HANDLERS = {
    "db.registry.read": (ctx) => registry.readRegistry(ctx.roots.tableRoot, ctx.player.id),
    "db.registry.write": writeRegistry,
    "db.game.ensure": ensureAdventure,
    "db.game.read": (ctx, p) => {
        const { target, error } = gameRequest(ctx, p);
        if (error) return error;
        const result = games.readDocument(target, p.key);
        return result.exists && p.key === "story" ? { ...result, data: withPlayerUi(ctx.roots.playerRoot, target.folder, result.data) } : result;
    },
    "db.game.readBatch": readDocuments,
    "db.game.hasDocument": (ctx, p) => {
        const { target, error } = gameRequest(ctx, p);
        return error || games.hasDocument(target, p.key);
    },
    "db.game.write": (ctx, p) => writeDocuments(ctx, p, [{ key: p?.key, data: p?.data, baseRev: p?.baseRev }]),
    "db.game.writeBatch": (ctx, p) => writeDocuments(ctx, p, p?.documents),
    "db.game.delete": removeGame,
    "db.game.rename": renameGame,
    "fs.move": (ctx, p) => files.handleTree(ctx.roots, "fs.move", p),
    "fs.deleteTree": (ctx, p) => files.handleTree(ctx.roots, "fs.deleteTree", p),
    "mp.presence": (ctx, p) => ({ ok: ctx.hub.setPresence(ctx.table.id, ctx.clientId, p || {}) }),
    "mp.chat.history": (ctx) => ({ ok: true, messages: ctx.chat.history(ctx.roots.tableDir) }),
    "mp.chat.send": (ctx, p) => {
        const result = ctx.chat.post(ctx.roots.tableDir, ctx.player, p?.text);
        if (result.ok) ctx.hub.broadcast(ctx.table.id, "chat", result.message);
        return result;
    },
    "mp.table.info": tableInfo,
    "mp.table.rotateInvite": (ctx) => ({ ok: true, invite: ctx.tables.rotateInvite(ctx.table) }),
    "mp.player.rename": renamePlayer,
    "mp.player.resetPassword": resetPassword,
    "mp.players.roster": roster,
    "mp.characters.owners": readOwners,
    "mp.characters.assign": assignCharacter,
};

async function dispatch(ctx, op, payload) {
    if (typeof op !== "string") return { ok: false, error: "unknown_op" };
    if (MASTER_ONLY.has(op) && ctx.player.role !== "master") return masterOnly;
    if (op.startsWith("fs.") && ctx.player.role !== "master") {
        const refused = playerFileError(ctx.roots, op, payload?.path);
        if (refused) return refused;
        const over = WRITE_BYTES[op] ? ctx.quota.check(ctx.roots, ctx.player.id, payload?.path, WRITE_BYTES[op](payload || {})) : null;
        if (over) return over;
    }
    if (op.startsWith("fs.") && !HANDLERS[op]) return files.handle(ctx.roots, op, payload || {});
    const handler = HANDLERS[op];
    if (!handler) return { ok: false, error: "unknown_op" };
    return handler(ctx, payload || {});
}

module.exports = { dispatch };
