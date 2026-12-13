(function (root) {
    "use strict";
    const clone = value => value === undefined ? null : JSON.parse(JSON.stringify(value));
    const ignored = new Set(["meta", "updatedAt", "lastRealTimestamp", "startConfiguredAt", "timeLedger"]);
    const storyUi = new Set(["calendar", "ui", "journey3d", "infiniteMap", "travel", "discoveryRegions"]);
    const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const identity = value => value && typeof value === "object" ? value.id ?? value.key ?? null : null;
    const name = value => String(value?.speakerName || value?.title || value?.name || value?.id || "");
    function diff(before, after, path = [], result = []) {
        if (equal(before, after)) return result;
        if (Array.isArray(before) && Array.isArray(after)) {
            const keyed = [...before, ...after].every(item => identity(item) !== null);
            if (keyed) {
                const left = new Map(before.map(item => [String(identity(item)), item]));
                const right = new Map(after.map(item => [String(identity(item)), item]));
                if (left.size === before.length && right.size === after.length) {
                    for (const key of new Set([...left.keys(), ...right.keys()])) {
                        const a = left.get(key), b = right.get(key);
                        diff(a, b, [...path, `${name(b || a)} [${key}]`], result);
                    }
                    const a = before.map(identity), b = after.map(identity);
                    if (a.length === b.length && a.every(key => right.has(String(key))) && !equal(a, b))
                        result.push({ path: [...path, "sıralama"], before: a, after: b, action: "edit" });
                    return result;
                }
            }
            if (before.length === after.length) {
                before.forEach((item, index) => diff(item, after[index], [...path, String(index + 1)], result));
                return result;
            }
        }
        if (before && after && !Array.isArray(before) && !Array.isArray(after) &&
            typeof before === "object" && typeof after === "object") {
            for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
                if (ignored.has(key) || key.startsWith("__")) continue;
                if (path[0] === "story" && storyUi.has(key)) continue;
                diff(before[key], after[key], [...path, key], result);
            }
        } else result.push({ path, before: clone(before), after: clone(after),
            action: before === undefined ? "add" : after === undefined ? "delete" : "edit" });
        return result;
    }
    root.AlekrythaeChronicleChanges = Object.freeze({ diff, clone });
})(typeof window === "undefined" ? globalThis : window);
