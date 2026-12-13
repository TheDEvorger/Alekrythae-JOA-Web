"use strict";
// Which player of the table owns which character, per adventure. Stored next to the documents
// in game.db (web-only table) so it follows a renamed adventure folder.
const fs = require("node:fs");
const { withDb, transaction, ensureGameSchema } = require("./sqlite");
const { buildIndex, scopeOwner } = require("../sync/access/records");

function readOwners(db) {
    const owners = {};
    for (const row of db.prepare("SELECT character_id, player_id FROM web_owners").all()) owners[row.character_id] = row.player_id;
    return owners;
}

function setOwner(db, characterId, playerId) {
    db.prepare(
        `INSERT INTO web_owners(character_id, player_id, assigned_utc) VALUES(?, ?, ?)
         ON CONFLICT(character_id) DO UPDATE SET player_id = excluded.player_id, assigned_utc = excluded.assigned_utc`,
    ).run(String(characterId), String(playerId), new Date().toISOString());
}

const clearOwner = (db, characterId) => db.prepare("DELETE FROM web_owners WHERE character_id = ?").run(String(characterId));

function listOwners(target) {
    if (!fs.existsSync(target.file)) return {};
    return withDb(target.file, (db) => (ensureGameSchema(db), readOwners(db)));
}

function storedDocument(db, key) {
    const json = db.prepare("SELECT json_text FROM documents WHERE document_key = ?").get(key)?.json_text;
    return json ? JSON.parse(json) : undefined;
}

function characterExists(db, characterId) {
    const list = storedDocument(db, "characters")?.characters;
    return Array.isArray(list) && list.some((record) => String(record?.id) === String(characterId));
}

// A character carried inside another player's character already belongs to that player.
function carriedBy(db, characterId, owners) {
    const index = buildIndex((key) => storedDocument(db, key));
    return scopeOwner(index, index.get(`character:${characterId}`)?.parent || "root", owners);
}

// The master gives an unowned character (or their own) to a table member. A player can only
// hand their own character back. A character that already belongs to another player stays.
function assignOwner(target, { characterId, playerId, actor }) {
    if (!fs.existsSync(target.file)) return { ok: false, error: "not_found" };
    return withDb(target.file, (db) => {
        ensureGameSchema(db);
        return transaction(db, () => {
            const owners = readOwners(db);
            const id = String(characterId || "");
            const holder = owners[id];
            if (!id || !characterExists(db, id)) return { ok: false, error: "not_found" };
            if (actor.role !== "master") {
                if (holder !== actor.id || playerId) return { ok: false, error: "not_owner" };
                clearOwner(db, id);
            } else if (holder && holder !== actor.id && holder !== playerId) {
                return { ok: false, error: "owned_by_player" };
            } else if (![actor.id, ""].includes(carriedBy(db, id, owners))) {
                return { ok: false, error: "owned_by_player" };
            } else if (playerId) setOwner(db, id, playerId);
            else clearOwner(db, id);
            return { ok: true, owners: readOwners(db) };
        });
    });
}

module.exports = { readOwners, setOwner, listOwners, assignOwner };
