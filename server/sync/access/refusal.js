"use strict";
// Whether the access filter undid something the writer had in front of them. Clients fill
// defaults into records they may only read (sheet modules, accent colours, an empty Tavern
// day) and seed shared catalogues; the filter drops those too, but the player changed nothing
// they can see, so they are not told. A refusal is reported only when a stored value the
// writer changed or removed comes back.
const { isObject, recordId } = require("./records");
const { equal } = require("../merge");

const keyed = (list) => list.every((record) => recordId(record) !== null);

// kept: the value the filter stored; asked: the value the writer sent (after the merge).
function undoesVisible(kept, asked) {
    if (kept === undefined || equal(kept, asked)) return false;
    if (asked === undefined) return true;
    if (Array.isArray(kept) && Array.isArray(asked)) {
        if (keyed(kept) && keyed(asked)) {
            const sent = new Map(asked.map((record) => [recordId(record), record]));
            return kept.some((record) => !sent.has(recordId(record)) || undoesVisible(record, sent.get(recordId(record))));
        }
        const sent = new Set(asked.map((value) => JSON.stringify(value)));
        return kept.some((value) => !sent.has(JSON.stringify(value)));
    }
    if (isObject(kept) && isObject(asked)) return Object.keys(kept).some((field) => undoesVisible(kept[field], asked[field]));
    return true;
}

module.exports = { undoesVisible };
