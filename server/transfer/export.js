"use strict";
// Export a table as a Core-compatible .alekdata (format alekrythae.meggy.data v2):
// consistent SQLite snapshots, SHA-256 per file, manifest listing every payload.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { withDb, WEB_TABLES } = require("../storage/sqlite");
const { ZipWriter } = require("./zip");

const FORMAT = "alekrythae.meggy.data";
const MANIFEST = "alekrythae-data-manifest.json";
const TRANSIENT = /(\.db-wal|\.db-shm|\.db-journal|\.tmp)$/i;

function* walk(dir, archive) {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en"));
    for (const entry of entries) {
        const full = path.join(dir, entry.name),
            relative = `${archive}/${entry.name}`;
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
            if (!entry.name.startsWith(".import-")) yield* walk(full, relative);
        } else if (entry.isFile() && !TRANSIENT.test(entry.name)) yield { full, archive: relative };
    }
}

// VACUUM INTO produces a consistent copy even while other writers use WAL.
function snapshotDatabase(source, workspace) {
    const target = path.join(workspace, `${crypto.randomUUID()}.db`);
    withDb(source, (db) => db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`), { create: false });
    const copy = new DatabaseSync(target);
    try {
        for (const table of WEB_TABLES) copy.exec(`DROP TABLE IF EXISTS ${table}`);
        copy.exec("VACUUM");
    } finally {
        copy.close();
    }
    const bytes = fs.readFileSync(target);
    fs.rmSync(target, { force: true });
    return bytes;
}

async function exportTable({ tableRoot, outFile, revision, appVersion }) {
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "joa-export-"));
    const zip = new ZipWriter(outFile);
    const files = [];
    let bytes = 0;
    try {
        for (const top of ["Data", "Games"]) {
            for (const file of walk(path.join(tableRoot, top), top)) {
                const data = file.full.toLowerCase().endsWith(".db") ? snapshotDatabase(file.full, workspace) : fs.readFileSync(file.full);
                await zip.add(file.archive, data, fs.statSync(file.full).mtime);
                files.push({ path: file.archive, size: data.length, sha256: crypto.createHash("sha256").update(data).digest("hex") });
                bytes += data.length;
            }
        }
        const games = fs.existsSync(path.join(tableRoot, "Games"))
            ? fs.readdirSync(path.join(tableRoot, "Games"), { withFileTypes: true }).filter((entry) => entry.isDirectory()).length
            : 0;
        const manifest = {
            format: FORMAT, formatVersion: 2, app: "Ałek’ryŧhæ JOA Web", appVersion: String(appVersion || "1.0.0"),
            architectureRevision: Number(revision) || 0, storage: "portable-sqlite-with-legacy-json-migration", reason: "export",
            createdUtc: new Date().toISOString(), gameCount: games, files,
        };
        await zip.add(MANIFEST, Buffer.from(JSON.stringify(manifest, null, 2), "utf8"), new Date());
        zip.finish();
        return { games, files: files.length, bytes };
    } catch (error) {
        zip.abort();
        fs.rmSync(outFile, { force: true });
        throw error;
    } finally {
        fs.rmSync(workspace, { recursive: true, force: true });
    }
}

module.exports = { exportTable, FORMAT, MANIFEST };
