#!/usr/bin/env node
"use strict";
// Ałek’ryŧhæ JOA web server: `node server/main.js [--port 8080] [--data <folder>]`.
// node:sqlite is stable enough for this workload but still flagged experimental.
process.removeAllListeners("warning");
process.on("warning", (warning) => {
    if (warning.name !== "ExperimentalWarning") console.warn(warning.stack || String(warning));
});

const { loadConfig } = require("./config");
const { createServer } = require("./http/app");
const { lanUrls } = require("./http/addresses");

const config = loadConfig();
const server = createServer(config);

const addresses = (port) => [`http://localhost:${port}/`, ...lanUrls(port)];

server.listen(config.port, config.host, () => {
    const port = server.address().port;
    console.log("Ałek’ryŧhæ JOA · çok oyunculu web sunucusu hazır");
    for (const url of addresses(port)) console.log(`  ${url}`);
    console.log(`  Veri klasörü: ${config.dataRoot}`);
    console.log("  Bu bilgisayardan açınca masa kurabilirsiniz. Uzaktan masa kurmak için anahtar:");
    console.log(`  ${config.adminKey}  (${config.dataRoot}${require("node:path").sep}server.json)`);
});

let stopping = false;
function stop() {
    if (stopping) return;
    stopping = true;
    console.log("Sunucu kapatılıyor…");
    server.joa.hub.close();
    server.close(() => process.exit(0));
    server.closeAllConnections?.();
    setTimeout(() => process.exit(0), 3000).unref();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
