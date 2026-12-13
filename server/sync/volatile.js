"use strict";
// Fields the application rewrites on every save although nothing changed for the table:
// bookkeeping timestamps and, in "story", the saving player's own view state (game.ui).
// They never decide whether a revision is new, so idle saves create no revisions and no
// broadcasts, and one player's panning cannot overwrite another player's view.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { atomicWrite } = require("../storage/files");

const PINNED = [["meta", "updatedAt"]];
const PINNED_BY_KEY = { story: [["game", "ui"]] };

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

function read(value, route) {
    let node = value;
    for (const part of route) {
        if (!isObject(node) || !Object.prototype.hasOwnProperty.call(node, part)) return { found: false };
        node = node[part];
    }
    return { found: true, value: node };
}

function write(value, route, source) {
    let node = value;
    for (const part of route.slice(0, -1)) {
        if (!isObject(node[part])) return;
        node = node[part];
    }
    const last = route[route.length - 1];
    if (source.found) node[last] = clone(source.value);
    else delete node[last];
}

// Copies the stored value of every pinned path into the incoming document.
function pin(key, incoming, stored) {
    if (!isObject(incoming) || !isObject(stored)) return incoming;
    const result = clone(incoming);
    for (const route of [...PINNED, ...(PINNED_BY_KEY[key] || [])])
        if (read(result, route.slice(0, -1)).found) write(result, route, read(stored, route));
    return result;
}

// A real change gets a fresh meta.updatedAt so exports still tell when it happened.
function stamp(document) {
    if (isObject(document?.meta)) document.meta.updatedAt = new Date().toISOString();
    return document;
}

// Per-player view state of the "story" document.
const uiFile = (playerRoot, folder) =>
    path.join(playerRoot, "..", "ui", `${crypto.createHash("sha256").update(String(folder)).digest("hex").slice(0, 32)}.json`);

function keepPlayerUi(playerRoot, folder, story) {
    const ui = read(story, ["game", "ui"]);
    if (ui.found) atomicWrite(uiFile(playerRoot, folder), Buffer.from(JSON.stringify(ui.value)));
}

function withPlayerUi(playerRoot, folder, story) {
    if (!isObject(story?.game)) return story;
    try {
        const ui = JSON.parse(fs.readFileSync(uiFile(playerRoot, folder), "utf8"));
        return { ...story, game: { ...story.game, ui } };
    } catch (_) {
        return story;
    }
}

module.exports = { pin, stamp, keepPlayerUi, withPlayerUi };
