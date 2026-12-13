"use strict";
// Atomic multi-document commit for one adventure. Every writer of a table goes through
// this lock: merge against concurrent revisions, append the chronicle, commit once.
const { withDb, transaction } = require("../storage/sqlite");
const games = require("../storage/game-db");
const { validDocumentKey } = require("../storage/paths");
const { ABSENT, merge3, equal } = require("./merge");
const { pin, stamp } = require("./volatile");
const { applyAccess } = require("./access/policy");
const { undoesVisible } = require("./access/refusal");
const { neutralizeMarkup } = require("./access/markup");
const owners = require("../storage/owners");

const locks = new Map();
function exclusive(name, task) {
    const previous = locks.get(name) || Promise.resolve();
    const run = previous.then(task, task);
    const tail = run.then(() => undefined, () => undefined);
    locks.set(name, tail);
    tail.then(() => {
        if (locks.get(name) === tail) locks.delete(name);
    });
    return run;
}

function checkDocuments(documents) {
    if (!Array.isArray(documents) || !documents.length || documents.length > 256) return "invalid_document_list";
    const keys = new Set();
    for (const doc of documents) {
        if (!doc || !validDocumentKey(doc.key) || keys.has(doc.key) || doc.data === undefined) return "invalid_document_key";
        if (doc.key === games.JOURNAL_KEY) return "invalid_document_key";
        keys.add(doc.key);
    }
    return "";
}

// True when two versions differ only in volatile bookkeeping fields.
const sameContent = (key, a, b) => equal(pin(key, a, b), b);

function mergeIncoming(db, doc, current) {
    if (!current.exists) return doc.data;
    const incoming = pin(doc.key, doc.data, current.data);
    const baseRev = Number(doc.baseRev) || 0;
    let merged = incoming;
    if (baseRev !== current.rev) {
        const base = baseRev > 0 ? games.revisionAt(db, doc.key, baseRev) : undefined;
        // Without the starting revision (blind create, or history pruned) both sides are kept
        // and conflicting fields keep the stored value for blind writes.
        const pinnedBase = base === undefined ? ABSENT : pin(doc.key, base, current.data);
        merged = merge3(pinnedBase, current.data, incoming, { preferOurs: baseRev <= 0 });
    }
    return equal(merged, current.data) ? current.data : stamp(JSON.parse(JSON.stringify(merged)));
}

// Refused changes leave a document equal to the stored one; it then keeps its revision.
// "refused" tells the writer only about undone edits, not about dropped defaults or seeds
// (a dropped document never existed in storage, so it is one of those). A player's new text
// loses its markup afterwards (access/markup.js); that is not reported as a refusal.
function restrict(access, db, merged, current) {
    const stored = (key) => (current(key).exists ? current(key).data : undefined);
    const allowed = applyAccess({ access, owners: owners.readOwners(db), documents: merged, read: stored });
    const asked = new Map(merged.map((doc) => [doc.key, doc.data]));
    let refused = false;
    const documents = allowed.documents.map(({ key, data: kept }) => {
        const value = current(key);
        const sent = asked.get(key);
        if (!(kept === sent || sameContent(key, kept, sent)) && undoesVisible(pin(key, kept, sent), sent)) refused = true;
        const data = access.role === "master" ? kept : neutralizeMarkup(kept, value.exists ? value.data : undefined);
        if (value.exists && (data === value.data || sameContent(key, data, value.data))) return { key, data: value.data };
        return { key, data: data === sent ? data : stamp(JSON.parse(JSON.stringify(data))) };
    });
    return { documents, claimed: allowed.claimed, refused };
}

// access: { role, playerId } of the writer; omitted for trusted internal writes.
function commitBatch({ target, documents, metadata = {}, chronicle, author = "", lockName = target.file, access = null }) {
    const problem = checkDocuments(documents);
    if (problem) return Promise.resolve({ ok: false, error: problem });
    return exclusive(lockName, () =>
        withDb(target.file, async (db) => {
            games.prepare(db, target.file);
            const cache = new Map();
            const current = (key) => {
                if (!cache.has(key)) {
                    const row = db.prepare("SELECT json_text FROM documents WHERE document_key = ?").get(key);
                    cache.set(key, row ? { exists: true, data: JSON.parse(row.json_text), rev: games.head(db, key) } : { exists: false, rev: 0 });
                }
                return cache.get(key);
            };
            const combined = documents.map((doc) => ({ key: doc.key, data: mergeIncoming(db, doc, current(doc.key)) }));
            const { documents: merged, claimed, refused } = access ? restrict(access, db, combined, current) : { documents: combined, claimed: null, refused: false };
            const output = chronicle
                ? await chronicle.prepare({
                      documents: merged,
                      metadata,
                      folder: target.folder,
                      read: async (key) => {
                          const value = current(key);
                          return value.exists ? { ok: true, exists: true, data: value.data } : { ok: true, exists: false };
                      },
                  })
                : merged;
            const before = new Map(output.map((doc) => [doc.key, current(doc.key).rev]));
            const revs = transaction(db, () => {
                if (claimed) owners.setOwner(db, claimed, access.playerId);
                return games.writeDocuments(db, output.map((doc) => ({ key: doc.key, json: JSON.stringify(doc.data) })), author);
            });
            const changed = Object.keys(revs).filter((key) => revs[key] !== before.get(key));
            const stored = new Map(merged.map((doc) => [doc.key, doc.data]));
            const mergedDocuments = {};
            for (const doc of documents)
                if (stored.has(doc.key) && !sameContent(doc.key, stored.get(doc.key), doc.data)) mergedDocuments[doc.key] = stored.get(doc.key);
            return { ok: true, folder: target.folder, revs, changed, merged: mergedDocuments, claimed, refused };
        }),
    );
}

module.exports = { commitBatch, exclusive };
