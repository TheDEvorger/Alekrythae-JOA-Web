"use strict";
// Three-way JSON merge for concurrent table edits.
//   base   = the server revision the writer's in-memory copy was derived from
//   ours   = the current server revision (someone else may have changed it)
//   theirs = the incoming document from the writer
// Objects merge per key, arrays of {id|key} records merge per record, arrays of unique
// strings merge as sets. A field changed on both sides resolves to the incoming value
// (or to the server value for blind writes). An edit always beats a concurrent delete.
const ABSENT = Symbol("absent");
const isPlain = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const own = (object, key) => (Object.prototype.hasOwnProperty.call(object, key) ? object[key] : ABSENT);

function equal(a, b) {
    if (a === b) return true;
    if (a === ABSENT || b === ABSENT || a === null || b === null) return false;
    if (typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) {
        if (a.length !== b.length) return false;
        for (let index = 0; index < a.length; index++) if (!equal(a[index], b[index])) return false;
        return true;
    }
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    for (const key of keys) if (own(b, key) === ABSENT || !equal(a[key], b[key])) return false;
    return true;
}

function keyOf(item) {
    if (!isPlain(item)) return null;
    const id = item.id ?? item.key;
    return typeof id === "string" || typeof id === "number" ? String(id) : null;
}

function keyedMap(list) {
    const map = new Map();
    for (const item of list) {
        const key = keyOf(item);
        if (key === null || map.has(key)) return null;
        map.set(key, item);
    }
    return map;
}

const sameSequence = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);
function sharedOrder(list, other) {
    const present = new Set(other);
    return list.filter((id) => present.has(id));
}

// The side that actually reordered shared records decides the order; theirs wins ties.
function chooseOrder(base, ours, theirs) {
    const ids = (list) => list.map(keyOf);
    const b = ids(base),
        o = ids(ours),
        t = ids(theirs);
    const theirsMoved = !sameSequence(sharedOrder(t, b), sharedOrder(b, t));
    const oursMoved = !sameSequence(sharedOrder(o, b), sharedOrder(b, o));
    return oursMoved && !theirsMoved ? o : t;
}

function mergeKeyed(base, ours, theirs, options) {
    const B = keyedMap(base),
        O = keyedMap(ours),
        T = keyedMap(theirs);
    if (!B || !O || !T) return null;
    const result = [],
        seen = new Set();
    const place = (id) => {
        if (seen.has(id)) return;
        seen.add(id);
        const value = merge3(B.get(id) ?? ABSENT, O.get(id) ?? ABSENT, T.get(id) ?? ABSENT, options);
        if (value !== ABSENT) result.push(value);
    };
    for (const id of chooseOrder(base, ours, theirs)) place(id);
    for (const id of [...O.keys(), ...T.keys()]) place(id);
    return result;
}

const isStringSet = (list) => list.every((value) => typeof value === "string") && new Set(list).size === list.length;
function mergeStringSets(base, ours, theirs) {
    if (![base, ours, theirs].every(isStringSet)) return null;
    const before = new Set(base),
        kept = new Set(ours);
    const removedByOurs = new Set(base.filter((value) => !kept.has(value)));
    const result = theirs.filter((value) => !removedByOurs.has(value));
    for (const value of ours) if (!before.has(value) && !result.includes(value)) result.push(value);
    return result;
}

function mergeObjects(base, ours, theirs, options) {
    const result = {};
    const keys = [...Object.keys(theirs), ...Object.keys(ours).filter((key) => own(theirs, key) === ABSENT)];
    for (const key of keys) {
        const value = merge3(own(base, key), own(ours, key), own(theirs, key), options);
        if (value !== ABSENT) result[key] = value;
    }
    return result;
}

function merge3(base, ours, theirs, options = {}) {
    if (equal(theirs, base)) return ours;
    if (equal(ours, base) || equal(ours, theirs)) return theirs;
    if (ours === ABSENT) return theirs;
    if (theirs === ABSENT) return ours;
    if (isPlain(ours) && isPlain(theirs)) return mergeObjects(isPlain(base) ? base : {}, ours, theirs, options);
    if (Array.isArray(ours) && Array.isArray(theirs)) {
        const before = Array.isArray(base) ? base : [];
        const merged = mergeKeyed(before, ours, theirs, options) ?? mergeStringSets(before, ours, theirs);
        if (merged) return merged;
    }
    return options.preferOurs ? ours : theirs;
}

module.exports = { ABSENT, merge3, equal };
