"use strict";
// One compressed request delivers the generated entry plus every manifest script/style.
// The browser bridge answers the bootstrap's fs.readText calls from it, so opening a
// table over the internet costs one round trip instead of one per module.
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const crypto = require("node:crypto");
const { splitRelative } = require("../storage/paths");

function manifestAssets(manifest) {
    const fields = ["preloads", "modules", "styles", "postStyles"];
    const assets = new Set(fields.flatMap((field) => (Array.isArray(manifest[field]) ? manifest[field] : [])));
    for (const asset of assets) if (!splitRelative(asset)) throw new Error(`Unsafe manifest path: ${asset}`);
    return [...assets].map((asset) => `Alekrythae.App/${asset}`);
}

function createBundler(productRoot) {
    let cached = null;
    return function bundle() {
        const read = (relative) => fs.readFileSync(path.join(productRoot, relative), "utf8").replace(/^﻿/, "");
        const manifestText = read("Alekrythae.App/manifest.json");
        const manifest = JSON.parse(manifestText);
        const paths = ["Alekrythae.alek", "Alekrythae.App/manifest.json", ...manifestAssets(manifest)];
        const stamp = paths
            .map((relative) => {
                const stat = fs.statSync(path.join(productRoot, relative));
                return `${relative}:${stat.size}:${Math.floor(stat.mtimeMs)}`;
            })
            .join("|");
        if (cached?.stamp === stamp) return cached;
        const files = {};
        for (const relative of paths) files[relative] = relative.endsWith("manifest.json") ? manifestText : read(relative);
        const build = crypto.createHash("sha256").update(stamp).digest("hex").slice(0, 16);
        const body = Buffer.from(JSON.stringify({ build, revision: manifest.architectureRevision, files }));
        cached = { stamp, build, etag: `"${build}"`, body, gzip: zlib.gzipSync(body, { level: 9 }) };
        return cached;
    };
}

function sendBundle(req, res, bundle) {
    const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache", ETag: bundle.etag, Vary: "Accept-Encoding" };
    if (req.headers["if-none-match"] === bundle.etag) {
        res.writeHead(304, headers);
        return res.end();
    }
    const gzip = /\bgzip\b/.test(String(req.headers["accept-encoding"] || ""));
    res.writeHead(200, { ...headers, ...(gzip ? { "Content-Encoding": "gzip" } : {}) });
    res.end(gzip ? bundle.gzip : bundle.body);
}

module.exports = { createBundler, sendBundle };
