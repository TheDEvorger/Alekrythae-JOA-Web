"use strict";
// The fs.* bridge operations over a virtual root:
//   Alekrythae.App/, Assets/, Musics/, *.alek  -> product package, read-only
//   Games/, LanguageData/                     -> the table's shared files
//   Data/Settings/                            -> the calling player's own settings
// Response shapes match Alekrythae Core's FileApiService.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { splitRelative, within } = require("./paths");

const PRODUCT = new Set(["Alekrythae.App", "Assets", "Musics"]);
const TABLE = new Set(["Games", "LanguageData"]);
const DATABASE = /\.db(-wal|-shm|-journal)?$/i;

function resolve(ctx, raw, { write = false, allowRoot = false } = {}) {
    const parts = splitRelative(raw, { allowRoot });
    if (!parts) return { error: "invalid_path" };
    if (!parts.length) return { root: true };
    const [top, second] = parts;
    let entry;
    if (top === "Data" && second === "Settings") entry = { full: within(ctx.playerRoot, parts.slice(2)) };
    else if (TABLE.has(top)) entry = { full: within(ctx.tableRoot, parts), table: true };
    else if (PRODUCT.has(top) || (parts.length === 1 && /\.alek$/i.test(top))) {
        if (write) return { error: "read_only" };
        entry = { full: within(ctx.productRoot, parts), product: true };
    } else return write ? { error: "outside_table" } : { missing: true };
    if (!entry.full) return { error: "invalid_path" };
    if (DATABASE.test(entry.full)) return { error: "protected_path" };
    return entry;
}

function atomicWrite(file, bytes) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${crypto.randomBytes(6).toString("hex")}.tmp`;
    try {
        fs.writeFileSync(temp, bytes);
        fs.renameSync(temp, file);
    } catch (error) {
        fs.rmSync(temp, { force: true });
        throw error;
    }
}

const stat = (file) => {
    try {
        return fs.lstatSync(file);
    } catch (_) {
        return null;
    }
};

function list(ctx, raw) {
    const target = resolve(ctx, raw, { allowRoot: true });
    if (target.error) return { ok: false, error: target.error };
    if (target.root) {
        const entry = stat(path.join(ctx.productRoot, "Alekrythae.alek"));
        const items = ["Alekrythae.App", "Assets", "Games", "Musics"].map((name) => ({ name, type: "directory" }));
        if (entry) items.push({ name: "Alekrythae.alek", type: "file", size: entry.size });
        return { ok: true, items };
    }
    if (target.missing || !stat(target.full)?.isDirectory()) return { ok: false, error: "not_found" };
    const items = [];
    for (const dirent of fs.readdirSync(target.full, { withFileTypes: true })) {
        if (dirent.isSymbolicLink() || DATABASE.test(dirent.name) || dirent.name.endsWith(".tmp")) continue;
        if (dirent.isDirectory()) items.push({ name: dirent.name, type: "directory" });
        else if (dirent.isFile()) items.push({ name: dirent.name, type: "file", size: stat(path.join(target.full, dirent.name))?.size || 0 });
    }
    return { ok: true, items };
}

function readFile(ctx, raw) {
    const target = resolve(ctx, raw);
    if (target.error) return { error: target.error };
    if (target.missing || !stat(target.full)?.isFile()) return { error: "not_found" };
    const text = fs.readFileSync(target.full, "utf8");
    return { text: text.charCodeAt(0) === 0xfeff ? text.slice(1) : text };
}

function writeBytes(ctx, raw, bytes) {
    const target = resolve(ctx, raw, { write: true });
    if (target.error) return { ok: false, error: target.error };
    if (stat(target.full)?.isDirectory()) return { ok: false, error: "invalid_path" };
    atomicWrite(target.full, bytes);
    return { ok: true };
}

function handle(ctx, op, payload = {}) {
    const p = typeof payload.path === "string" ? payload.path : "";
    switch (op) {
        case "fs.list":
            return list(ctx, p);
        case "fs.readText": {
            const read = readFile(ctx, p);
            return read.error ? { ok: false, error: read.error } : { ok: true, content: read.text };
        }
        case "fs.readJson": {
            const read = readFile(ctx, p);
            if (read.error) return { ok: false, error: read.error };
            try {
                return { ok: true, data: JSON.parse(read.text) };
            } catch (_) {
                return { ok: false, error: "invalid_json" };
            }
        }
        case "fs.writeText":
            return writeBytes(ctx, p, Buffer.from(String(payload.content ?? ""), "utf8"));
        case "fs.writeJson":
            return writeBytes(ctx, p, Buffer.from(JSON.stringify(payload.data ?? {}, null, 2), "utf8"));
        case "fs.writeBinary": {
            const base64 = String(payload.base64 || "");
            if (!base64) return { ok: false, error: "empty_data" };
            return writeBytes(ctx, p, Buffer.from(base64, "base64"));
        }
        case "fs.exists": {
            const target = resolve(ctx, p);
            if (target.error) return { ok: false, error: target.error };
            const entry = target.missing ? null : stat(target.full);
            if (!entry) return { ok: true, exists: false };
            return { ok: true, exists: true, type: entry.isDirectory() ? "directory" : "file" };
        }
        case "fs.mkdir": {
            const target = resolve(ctx, p, { write: true });
            if (target.error) return { ok: false, error: target.error };
            fs.mkdirSync(target.full, { recursive: true });
            return { ok: true };
        }
        case "fs.delete": {
            const target = resolve(ctx, p, { write: true });
            if (target.error) return { ok: false, error: target.error };
            const entry = stat(target.full);
            if (entry?.isDirectory()) return { ok: false, error: "directory_delete_disabled" };
            if (!entry) return { ok: false, error: "not_found" };
            fs.rmSync(target.full);
            return { ok: true };
        }
        default:
            return { ok: false, error: "unknown_op" };
    }
}

// Tree moves and deletes are master-only; the dispatcher checks the role first.
function handleTree(ctx, op, payload = {}) {
    if (op === "fs.deleteTree") {
        const target = resolve(ctx, String(payload.path || ""), { write: true });
        if (target.error) return { ok: false, error: target.error };
        const parts = splitRelative(String(payload.path || ""));
        if (parts.length < 2) return { ok: false, error: "protected_path" };
        if (!stat(target.full)?.isDirectory()) return { ok: false, error: "not_found" };
        fs.rmSync(target.full, { recursive: true, force: true });
        return { ok: true };
    }
    const source = resolve(ctx, String(payload.source || ""), { write: true });
    const destination = resolve(ctx, String(payload.destination || ""), { write: true });
    if (source.error || destination.error) return { ok: false, error: source.error || destination.error };
    if (source.full === destination.full) return { ok: true };
    if (stat(destination.full)) return { ok: false, error: "destination_exists" };
    if (!stat(source.full)) return { ok: false, error: "not_found" };
    fs.mkdirSync(path.dirname(destination.full), { recursive: true });
    fs.renameSync(source.full, destination.full);
    return { ok: true };
}

module.exports = { resolve, handle, handleTree, atomicWrite, writeBytes };
