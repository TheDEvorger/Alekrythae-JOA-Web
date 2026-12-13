"use strict";
// Evaluate one expression file on a BASIC surface of the private native host and print the JSON result.
// Usage: node tools/native-probe.cjs --surface opening --expr <file.js> [--shot out.png]
const fs = require("node:fs"), path = require("node:path");
const { launch } = require("./native-host.cjs"), { toSurface } = require("./basic-surfaces.cjs");
const argument = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
(async () => {
    const surface = argument("--surface") || "opening", host = await launch({ timeoutSeconds: 600 });
    try {
        await toSurface(host, surface);
        const result = await host.evaluate(fs.readFileSync(path.resolve(argument("--expr")), "utf8"));
        console.log(JSON.stringify(result, null, 1));
        if (argument("--shot")) await host.screenshot(path.resolve(argument("--shot")));
    } catch (error) { console.error(String(error.stack || error)); process.exitCode = 1; }
    finally { await host.close({ exitThroughFarewell: surface !== "opening" }).catch(() => false); }
})();
