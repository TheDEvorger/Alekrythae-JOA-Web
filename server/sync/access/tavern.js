"use strict";
// What a player may change in the shared "story" document: Tavern lines spoken by their own
// characters, their own characters stepping on or off the stage, and the story clock moving
// forward by at most the length of those lines (the application advances it per speech).
// Everything else in "story" (calendar, T, scenes, settings) belongs to the master.
const { isObject } = require("./records");

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Lore calendar: 6 months x 24 days, 36 hours, 240 minutes, 24 seconds (legacy constants).
const ALEK = { minute: 24, hour: 24 * 240, day: 24 * 240 * 36, month: 24, year: 24 * 6 };
function absoluteSeconds(time, mode) {
    const n = (value, min = 0) => Math.max(min, Number(value) || 0);
    if (!isObject(time)) return NaN;
    if (mode === "other_realm") {
        const days = (n(time.year, 1) - 1) * 360 + (n(time.month, 1) - 1) * 30 + (n(time.day, 1) - 1);
        return ((days * 24 + n(time.hour)) * 60 + n(time.minute)) * 60 + n(time.second);
    }
    if (mode === "real_world") return NaN;
    const days = n(time.year) * ALEK.year + (n(time.month, 1) - 1) * ALEK.month + (n(time.day, 1) - 1);
    return days * ALEK.day + n(time.hour) * ALEK.hour + n(time.minute) * ALEK.minute + n(time.second);
}

function addedSpeech(current, incoming, ownIds) {
    const known = new Set((current?.messages || []).map((message) => String(message?.id)));
    return (Array.isArray(incoming?.messages) ? incoming.messages : []).filter((message) =>
        isObject(message) && message.id !== undefined && !known.has(String(message.id)) &&
        message.speakerType === "character" && ownIds.has(String(message.speakerId)));
}

function stage(base, incoming, ownIds) {
    const days = isObject(incoming?.days) ? incoming.days : {};
    for (const [dayKey, day] of Object.entries(days)) {
        const wanted = (Array.isArray(day?.speakerIds) ? day.speakerIds : []).filter((id) => ownIds.has(String(id)));
        const existing = isObject(base.days?.[dayKey]) ? base.days[dayKey] : null;
        const before = Array.isArray(existing?.speakerIds) ? existing.speakerIds : [];
        const kept = before.filter((id) => !ownIds.has(String(id)) || wanted.some((value) => String(value) === String(id)));
        const added = wanted.filter((id) => !kept.some((value) => String(value) === String(id)));
        const next = [...kept, ...added];
        if (existing) {
            if (!same(next, before)) existing.speakerIds = next;
        } else if (added.length) {
            if (!isObject(base.days)) base.days = {};
            base.days[dayKey] = { speakerIds: next, notes: [], locationId: null, ambiance: null, bard: null };
        }
    }
}

// Accept the writer's clock only when it moved forward by no more than the new lines took.
function clock(base, incoming, spoken) {
    const allowed = spoken.reduce((sum, message) => sum + Math.max(0, Math.round(Number(message.durationSeconds) || 0)), 0);
    const mode = String(base.game?.mode || incoming?.game?.mode || "alekrytha");
    const before = absoluteSeconds(base.game?.time, mode),
        after = absoluteSeconds(incoming?.game?.time, mode);
    if (!(allowed > 0) || !(after > before) || after - before > allowed + 1) return;
    base.game.time = clone(incoming.game.time);
    for (const field of ["currentYear", "currentMonth", "selectedDay"])
        if (isObject(base.calendar) && incoming.calendar?.[field] !== undefined) base.calendar[field] = incoming.calendar[field];
    const ledger = Array.isArray(base.game.timeLedger) ? base.game.timeLedger : (base.game.timeLedger = []);
    const known = new Set(ledger.map((entry) => String(entry?.id)));
    let budget = allowed;
    for (const entry of incoming.game?.timeLedger || []) {
        const seconds = Math.max(0, Number(entry?.seconds) || 0);
        if (!isObject(entry) || known.has(String(entry.id)) || seconds > budget) continue;
        ledger.push(clone(entry));
        budget -= seconds;
    }
    if (ledger.length > 240) ledger.splice(0, ledger.length - 240);
}

// Returns the player's version of "story" built on the stored one; entity cards are
// filtered separately by the record policy.
function playerStory(current, incoming, ownIds) {
    const base = clone(current ?? incoming);
    if (!isObject(base)) return base;
    const spoken = addedSpeech(current, incoming, ownIds);
    if (spoken.length) base.messages = [...(Array.isArray(base.messages) ? base.messages : []), ...clone(spoken)];
    stage(base, incoming, ownIds);
    if (spoken.length && isObject(base.game)) clock(base, incoming, spoken);
    return base;
}

module.exports = { playerStory, absoluteSeconds };
