"use strict";
// Text a player writes into the shared adventure is shown to everyone at the table, and parts
// of the application still build screens from strings with innerHTML. A player's new or changed
// text therefore never carries markup: a "<" that would open a tag, comment or declaration
// becomes "‹" (U+2039), so it reads the same but cannot become an element. "<3" or "a < b" stay.
// Text that is already stored (the master's, an import's) is left exactly as it is, and the
// master's own writes are not touched: the master runs the host and is trusted with the page.
const MARKUP = /<[A-Za-z!/?]/;
const TAG_OPEN = /<(?=[A-Za-z!/?])/g;
const SAFE_OPEN = "‹";

function collectStrings(value, out) {
    if (typeof value === "string") out.add(value);
    else if (Array.isArray(value)) for (const item of value) collectStrings(item, out);
    else if (value && typeof value === "object") for (const item of Object.values(value)) collectStrings(item, out);
    return out;
}

// Returns `data` itself when nothing changes, otherwise a copy with only the changed branches new.
function neutralizeMarkup(data, stored) {
    let known = null;
    const visit = (value) => {
        if (typeof value === "string") {
            if (!MARKUP.test(value)) return value;
            known ??= collectStrings(stored, new Set());
            return known.has(value) ? value : value.replace(TAG_OPEN, SAFE_OPEN);
        }
        if (Array.isArray(value)) {
            let copy = null;
            value.forEach((item, index) => {
                const next = visit(item);
                if (next !== item) (copy ??= value.slice())[index] = next;
            });
            return copy || value;
        }
        if (value && typeof value === "object") {
            let copy = null;
            for (const [key, item] of Object.entries(value)) {
                const next = visit(item);
                if (next !== item) (copy ??= { ...value })[key] = next;
            }
            return copy || value;
        }
        return value;
    };
    return visit(data);
}

module.exports = { neutralizeMarkup, SAFE_OPEN };
