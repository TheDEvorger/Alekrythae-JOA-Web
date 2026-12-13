"use strict";
// Mevcudat cards that can sit inside each other, by the document that stores them. A card's
// place is its containerKey: "root" or "<type>:<id>". Everything inside a player's character
// (items, nested cards, anything given to it) belongs to that character's owner.
const COLLECTIONS = Object.freeze({
    characters: { path: ["characters"], type: () => "character" },
    locations: { path: ["locations"], type: () => "location" },
    groups: { path: ["groups"], type: () => "group" },
    mounts: { path: ["mounts"], type: () => "mount" },
    story: { path: ["game", "entityCards"], type: (record) => String(record?.entityType || "") },
});

// Fields that only say where a card is; moving a card changes nothing else.
const SPATIAL_FIELDS = Object.freeze(["containerKey", "containerSection", "parentCharacterId", "parentLocationId", "locationId", "joaOrder", "updatedAt"]);

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const CONTAINER_KEY = /^[a-z]+:[^:]+$/;

function listAt(doc, path) {
    let node = doc;
    for (const part of path) {
        if (!isObject(node)) return null;
        node = node[part];
    }
    return Array.isArray(node) ? node : null;
}

function recordId(record) {
    const id = record?.id;
    return typeof id === "string" || typeof id === "number" ? String(id) : null;
}

// Mirrors the application's entityContainerKey(): a stored key wins, older records fall back
// to their location id.
function parentKey(record, type) {
    const key = record?.containerKey;
    if (typeof key === "string") return key === "root" || CONTAINER_KEY.test(key) ? key : "root";
    const location = type === "location" ? record?.parentLocationId : record?.locationId;
    return location ? `location:${location}` : "root";
}

// key -> { type, id, parent } for every card in the given documents (missing ones read).
function buildIndex(read) {
    const index = new Map();
    for (const [docKey, collection] of Object.entries(COLLECTIONS)) {
        const list = listAt(read(docKey), collection.path) || [];
        for (const record of list) {
            const id = recordId(record);
            const type = collection.type(record);
            if (id === null || !type) continue;
            index.set(`${type}:${id}`, { type, id, parent: parentKey(record, type) });
        }
    }
    return index;
}

// The player who owns the character a card is (or sits inside); "" when nobody does.
function scopeOwner(index, key, owners) {
    const seen = new Set();
    let current = String(key || "");
    while (current && current !== "root" && !seen.has(current)) {
        seen.add(current);
        const node = index.get(current);
        if (!node) return "";
        if (node.type === "character" && owners[node.id]) return owners[node.id];
        current = node.parent;
    }
    return "";
}

function withoutSpatial(record) {
    if (!isObject(record)) return record;
    const copy = { ...record };
    for (const field of SPATIAL_FIELDS) delete copy[field];
    return copy;
}

module.exports = { COLLECTIONS, SPATIAL_FIELDS, isObject, listAt, recordId, buildIndex, scopeOwner, withoutSpatial };
