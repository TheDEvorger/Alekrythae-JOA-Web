"use strict";
// Who may change what in a shared adventure. Runs after the three-way merge and before the
// chronicle, inside the adventure's write lock, against the stored documents:
//   master: everything, except a player's character and what sits inside it. The master may
//           still move that character card and put new things into it (give items).
//   player: their own character and what sits inside it (one character may be created when
//           they have none), their own Tavern lines/stage presence, and their own cards sent
//           to the Mahzen. Everything else keeps its stored value.
// A refused change is not an error: the stored value wins and travels back to the writer.
const { COLLECTIONS, SPATIAL_FIELDS, isObject, listAt, recordId, buildIndex, scopeOwner, withoutSpatial } = require("./records");
const { playerStory } = require("./tavern");
const { equal } = require("../merge");

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

function setList(doc, path, list) {
    let node = doc;
    for (const part of path.slice(0, -1)) {
        if (!isObject(node[part])) node[part] = {};
        node = node[part];
    }
    node[path[path.length - 1]] = list;
}

// Keeps the incoming order; refused deletions go back near their old position.
function mergeList(currentList, incomingList, decide, master) {
    const currentById = new Map();
    for (const record of currentList) if (recordId(record) !== null) currentById.set(recordId(record), record);
    const seen = new Set();
    const out = [];
    for (const record of incomingList) {
        const id = recordId(record);
        if (id === null) {
            if (master) out.push(record);
            continue;
        }
        seen.add(id);
        const kept = decide(id, currentById.get(id), record);
        if (kept !== undefined) out.push(kept);
    }
    currentList.forEach((record, position) => {
        const id = recordId(record);
        if (id === null) {
            if (!master) out.splice(Math.min(position, out.length), 0, record);
            return;
        }
        if (seen.has(id)) return;
        const kept = decide(id, record, undefined);
        if (kept !== undefined) out.splice(Math.min(position, out.length), 0, kept);
    });
    return clone(out);
}

function createDecider(ctx, collection) {
    const { master, me, owners, before, after } = ctx;
    return (id, stored, incoming) => {
        const type = collection.type(stored || incoming);
        const key = `${type}:${id}`;
        const ownerBefore = stored ? scopeOwner(before, key, owners) : "";
        const ownerAfter = incoming ? scopeOwner(after, key, owners) : "";
        const ownCharacter = type === "character" && owners[id] !== undefined;
        if (master) {
            if (!stored || !ownerBefore || ownerBefore === me) return incoming;
            if (!incoming || !ownCharacter || owners[id] !== ownerBefore) return stored;
            // The master may move a player's character card but not change its sheet.
            if (equal(withoutSpatial(stored), withoutSpatial(incoming))) return incoming;
            const moved = { ...stored };
            for (const field of SPATIAL_FIELDS) if (field in incoming) moved[field] = incoming[field];
            return moved;
        }
        if (!stored) return ownerAfter === me ? incoming : undefined;
        if (ownerBefore !== me) return stored;
        if (!incoming) return ownCharacter ? stored : undefined;
        return ownerAfter === me ? incoming : stored;
    };
}

// A player without a character in this adventure may create exactly one: it becomes theirs.
function claimFor(ctx, documents, read) {
    if (ctx.master || Object.values(ctx.owners).includes(ctx.me)) return null;
    const incoming = documents.find((doc) => doc.key === "characters")?.data;
    const stored = new Set((listAt(read("characters"), ["characters"]) || []).map(recordId));
    const created = (listAt(incoming, ["characters"]) || []).find((record) => recordId(record) !== null && !stored.has(recordId(record)));
    return created ? recordId(created) : null;
}

function filterCollection(ctx, key, current, incoming) {
    const collection = COLLECTIONS[key];
    let base;
    if (ctx.master) base = clone(incoming);
    else if (key === "story") base = playerStory(current, incoming, ctx.ownIds);
    else base = clone(current ?? incoming);
    if (!isObject(base)) return ctx.master ? base : current;
    const list = mergeList(listAt(current, collection.path) || [], listAt(incoming, collection.path) || [], createDecider(ctx, collection), ctx.master);
    if (list.length || listAt(base, collection.path)) setList(base, collection.path, list);
    return base;
}

// Mahzen entries must describe cards that really left; players may only add their own.
function filterForgotten(ctx, current, incoming, finalIndex) {
    const known = new Set((current?.entries || []).map((entry) => String(entry?.id)));
    const added = (Array.isArray(incoming?.entries) ? incoming.entries : []).filter((entry) => isObject(entry) && !known.has(String(entry.id)));
    const allowed = new Set(added.filter((entry) => {
        const key = String(entry.key || "");
        if (finalIndex.has(key)) return false;
        return ctx.master || scopeOwner(ctx.before, key, ctx.owners) === ctx.me;
    }).map((entry) => String(entry.id)));
    if (ctx.master) {
        if (!isObject(incoming)) return incoming;
        return { ...clone(incoming), entries: clone((incoming.entries || []).filter((entry) => !added.includes(entry) || allowed.has(String(entry.id)))) };
    }
    const base = clone(current ?? { ...incoming, entries: [] });
    if (!isObject(base)) return current;
    base.entries = [...(Array.isArray(base.entries) ? base.entries : []), ...clone(added.filter((entry) => allowed.has(String(entry.id))))];
    return base;
}

// documents: merged [{ key, data }]; read(key): stored data or undefined.
// Returns the documents to store and the character this writer claimed, if any.
function applyAccess({ access, owners = {}, documents, read }) {
    if (!access) return { documents, claimed: null };
    const ctx = { master: access.role === "master", me: String(access.playerId || ""), owners: { ...owners } };
    const claimed = claimFor(ctx, documents, read);
    if (claimed) ctx.owners[claimed] = ctx.me;
    ctx.ownIds = new Set(Object.keys(ctx.owners).filter((id) => ctx.owners[id] === ctx.me));
    const incoming = new Map(documents.map((doc) => [doc.key, doc.data]));
    ctx.before = buildIndex(read);
    ctx.after = buildIndex((key) => (incoming.has(key) ? incoming.get(key) : read(key)));
    const output = new Map();
    for (const doc of documents) {
        if (doc.key === "forgotten") continue;
        const current = read(doc.key);
        const data = COLLECTIONS[doc.key] ? filterCollection(ctx, doc.key, current, doc.data) : ctx.master ? doc.data : current;
        if (data !== undefined) output.set(doc.key, data);
    }
    const forgotten = incoming.has("forgotten") ? incoming.get("forgotten") : undefined;
    if (incoming.has("forgotten")) {
        const finalIndex = buildIndex((key) => (output.has(key) ? output.get(key) : read(key)));
        const data = filterForgotten(ctx, read("forgotten"), forgotten, finalIndex);
        if (data !== undefined) output.set("forgotten", data);
    }
    const kept = documents.filter((doc) => output.has(doc.key)).map((doc) => ({ key: doc.key, data: output.get(doc.key) }));
    const stillClaimed = claimed && (listAt(output.get("characters"), ["characters"]) || []).some((record) => recordId(record) === claimed);
    return { documents: kept, claimed: stillClaimed ? claimed : null };
}

module.exports = { applyAccess };
