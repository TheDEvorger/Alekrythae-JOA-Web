"use strict";
// Raw-body routes: media upload, .alekdata export (download) and import (upload).
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { json, readBody, SECURITY_HEADERS } = require("./respond");
const files = require("../storage/files");
const { playerFileError, PLAYER_FILE_BYTES } = require("../storage/player-files");
const { exclusive } = require("../sync/batch");
const { exportTable } = require("../transfer/export");
const { importPackage } = require("../transfer/import");

function receiveFile(req, file, limit) {
    return new Promise((resolve, reject) => {
        if (Number(req.headers["content-length"] || 0) > limit) return reject(Object.assign(new Error("payload_too_large"), { status: 413 }));
        const out = fs.createWriteStream(file, { flags: "wx" });
        let size = 0;
        req.on("data", (chunk) => {
            size += chunk.length;
            if (size > limit) {
                req.destroy();
                out.destroy();
                reject(Object.assign(new Error("payload_too_large"), { status: 413 }));
            }
        });
        req.pipe(out);
        out.on("finish", () => resolve(size));
        out.on("error", reject);
        req.on("error", reject);
    });
}

const stamp = () => new Date().toISOString().replace(/[:T]/g, "-").replace(/\..+$/, "");
const temporary = (suffix) => path.join(os.tmpdir(), `joa-${crypto.randomUUID()}${suffix}`);

async function upload(req, res, ctx, url) {
    const target = String(url.searchParams.get("path") || "");
    const master = ctx.player.role === "master";
    const refused = master ? null : playerFileError(ctx.roots, "upload", target);
    if (refused) return json(res, 403, refused);
    const body = await readBody(req, master ? ctx.config.limits.upload : PLAYER_FILE_BYTES);
    if (!body.length) return json(res, 400, { ok: false, error: "empty_data" });
    const over = master ? null : ctx.quota.check(ctx.roots, ctx.player.id, target, body.length);
    if (over) return json(res, 413, over);
    return json(res, 200, files.writeBytes(ctx.roots, target, body));
}

async function download(req, res, ctx) {
    const file = temporary(".alekdata");
    try {
        const manifest = JSON.parse(fs.readFileSync(path.join(ctx.config.productRoot, "Alekrythae.App", "manifest.json"), "utf8"));
        const result = await exclusive(`transfer:${ctx.table.id}`, () =>
            exportTable({ tableRoot: ctx.roots.tableRoot, outFile: file, revision: manifest.architectureRevision, appVersion: ctx.config.version }));
        const name = `Alekrythae-Meggy-Veri-${stamp()}.alekdata`;
        res.writeHead(200, {
            ...SECURITY_HEADERS,
            "Content-Type": "application/octet-stream",
            "Content-Length": fs.statSync(file).size,
            "Content-Disposition": `attachment; filename="${name}"`,
            "Cache-Control": "no-store",
            "X-JOA-Games": String(result.games),
            "X-JOA-Files": String(result.files),
            "Access-Control-Expose-Headers": "X-JOA-Games, X-JOA-Files, Content-Disposition",
        });
        const stream = fs.createReadStream(file);
        stream.pipe(res);
        await new Promise((resolve) => res.on("close", resolve));
    } finally {
        fs.rmSync(file, { force: true });
    }
}

async function receive(req, res, ctx) {
    const file = temporary(".upload");
    try {
        await receiveFile(req, file, ctx.config.limits.import);
        const result = await exclusive(`transfer:${ctx.table.id}`, () =>
            importPackage({ packageFile: file, tableDir: ctx.roots.tableDir, tableRoot: ctx.roots.tableRoot, player: ctx.player }));
        ctx.hub.broadcast(ctx.table.id, "registry", { rev: 0, origin: ctx.clientId, by: ctx.player.name, imported: result.importedAdventures });
        return json(res, 200, result);
    } catch (error) {
        if (error.status) throw error;
        return json(res, 200, { ok: false, error: String(error.message || error) });
    } finally {
        fs.rmSync(file, { force: true });
    }
}

function handle(action, req, res, ctx, url) {
    if (action === "upload" && req.method === "POST") return upload(req, res, ctx, url);
    if (ctx.player.role !== "master") return json(res, 403, { ok: false, error: "master_only", message: "Bu işlemi yalnız masanın Anlatıcısı yapabilir." });
    if (action === "export" && req.method === "GET") return download(req, res, ctx);
    if (action === "import" && req.method === "POST") return receive(req, res, ctx);
    return json(res, 404, { ok: false, error: "not_found" });
}

module.exports = { handle };
