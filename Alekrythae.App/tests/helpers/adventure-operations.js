"use strict";
const { loadingHarness } = require("./adventure-loading");
function operationsHarness() {
    const h = loadingHarness(async (path) => ({ source: path })),
        c = h.ctx;
    Object.assign(c.activeAdventure, { name: "Alpha", cover: "Games/A/Media/cover.png" });
    c.adventureRegistry.adventures.push({ id: "B", name: "Beta", folder: "B" });
    c.normalizeAdventureName = c.normalizeAdventureFolder = (name) => String(name).trim();
    c.adventureNameExists = (name, id) =>
        c.adventureRegistry.adventures.some((record) => record.id !== id && record.name === name);
    c.__alekGameRename = async (from, to) => {
        h.log.push(`move:${from}:${to}`);
        return { ok: true };
    };
    c.__alekGameDelete = async (folder) => {
        h.log.push(`delete:${folder}`);
        return { ok: true };
    };
    c.joaDocumentStore.flush = async (folder) => {
        h.log.push(`flush:${folder}`);
        return true;
    };
    c.joaDocumentStore.forget = async (folder) => h.log.push(`forget:${folder}`);
    c.writeAdventureRegistry = async (registry = c.adventureRegistry) => {
        h.log.push(`registry:${registry.activeId}:${registry.adventures.map((record) => record.folder).join(",")}`);
    };
    c.renderAdventureManager = () => h.log.push("manager");
    c.setDataTransferBusy = (busy, kind = "") => h.log.push(`busy:${busy}:${kind}`);
    c.location = { reload: () => h.log.push("reload") };
    c.__alekResolveAdventureReturnSurface = () => "inventory";
    c.adventureManagerShade = { isConnected: true };
    c.initializeAdventureModeData = async (record) => h.log.push(`initialize:${record.id}`);
    for (const name of [
        "beginDataTransferLock",
        "endDataTransferLock",
        "joaAdventureOperations",
        "joaAdventureRecords",
        "joaAdventureTransfers",
        "exportAllMeggyData",
    ])
        h.init(name);
    return h;
}
module.exports = { operationsHarness };
