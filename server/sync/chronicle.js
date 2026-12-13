"use strict";
// The chronicle (MD history) is appended in the same commit as the documents it describes.
// In a shared table two browsers must not both append page N, so the server runs the
// product's own chronicle modules inside the per-adventure write lock.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SOURCES = ["modules/chronicle/changes.js", "modules/chronicle/store.js"];

function loadChronicle(productRoot) {
    const sandbox = vm.createContext({ console });
    for (const source of SOURCES) {
        const file = path.join(productRoot, "Alekrythae.App", source);
        vm.runInContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
    }
    if (!sandbox.AlekrythaeChronicleStore) throw new Error("Chronicle store could not be loaded.");
    const store = sandbox.AlekrythaeChronicleStore.create();
    // Values cross the VM boundary as JSON so no foreign prototypes leak into storage.
    return Object.freeze({
        async prepare({ documents, metadata, folder, read }) {
            const output = await store.prepare({
                documents: JSON.parse(JSON.stringify(documents)),
                metadata: JSON.parse(JSON.stringify(metadata || {})),
                folder,
                read: async (key) => JSON.parse(JSON.stringify(await read(key))),
            });
            return JSON.parse(JSON.stringify(output));
        },
    });
}

module.exports = { loadChronicle };
