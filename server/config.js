"use strict";
// Command line / environment configuration. Data lives outside the product package so
// updating the application never touches the tables' saves.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function readArgs(argv) {
    const args = {};
    for (let index = 0; index < argv.length; index++) {
        const match = /^--([a-z-]+)(?:=(.*))?$/.exec(argv[index]);
        if (!match) continue;
        const next = argv[index + 1];
        args[match[1]] = match[2] ?? (next !== undefined && !next.startsWith("--") ? argv[++index] : "true");
    }
    return args;
}

function serverSecrets(dataRoot, explicitKey) {
    const file = path.join(dataRoot, "server.json");
    let stored = {};
    try {
        stored = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (_) {
        stored = {};
    }
    if (!stored.adminKey) {
        stored.adminKey = crypto.randomBytes(18).toString("base64url");
        fs.mkdirSync(dataRoot, { recursive: true });
        fs.writeFileSync(file, JSON.stringify(stored, null, 2));
    }
    return { adminKey: explicitKey || stored.adminKey };
}

function loadConfig(argv = process.argv.slice(2), env = process.env) {
    const args = readArgs(argv);
    const productRoot = path.resolve(args.product || path.join(__dirname, ".."));
    const dataRoot = path.resolve(args.data || env.JOA_DATA_DIR || path.join(productRoot, "server-data"));
    const { adminKey } = serverSecrets(dataRoot, args["admin-key"] || env.JOA_ADMIN_KEY || "");
    const version = (() => {
        try {
            return fs.readFileSync(path.join(productRoot, "VERSION"), "utf8").trim();
        } catch (_) {
            return "1.0.0";
        }
    })();
    return Object.freeze({
        productRoot,
        dataRoot,
        port: Number(args.port || env.PORT || 8080),
        host: String(args.host || env.JOA_HOST || "0.0.0.0"),
        adminKey,
        openTables: String(args["open-tables"] || env.JOA_OPEN_TABLES || "false") === "true",
        // Address players use from outside (tunnel, reverse proxy or domain); invite links point here.
        publicUrl: String(args["public-url"] || env.JOA_PUBLIC_URL || ""),
        version,
        limits: { rpc: 96 * 1024 ** 2, upload: 512 * 1024 ** 2, import: 8 * 1024 ** 3 },
    });
}

module.exports = { loadConfig, readArgs };
