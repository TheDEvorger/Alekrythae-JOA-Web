(function (root) {
    "use strict";
    const weight = (item) =>
        item?.isTravelGroup !== true && String(item?.entityType || item?.type || "") === "character" ? 1 : 0;
    function create(records) {
        const byKey = new Map(),
            children = new Map(),
            remaining = new Map(),
            totals = new Map(),
            resolved = new Set();
        let duplicateKeys = false;
        for (const item of records) {
            const key = String(item.key || ""),
                parent = String(item.parentKey || "root");
            if (byKey.has(key)) duplicateKeys = true;
            byKey.set(key, item);
            totals.set(key, weight(item));
            if (!children.has(parent)) children.set(parent, []);
            children.get(parent).push(item);
        }
        // Process each valid forest edge once, from leaves to roots. Deep group
        // chains do not recurse and do not rescan every ancestor's descendants.
        const pending = [];
        if (!duplicateKeys)
            for (const key of byKey.keys()) {
                const count = children.get(key)?.length || 0;
                remaining.set(key, count);
                if (!count) pending.push(key);
            }
        for (let index = 0; index < pending.length; index++) {
            const key = pending[index],
                parent = String(byKey.get(key).parentKey || "root");
            resolved.add(key);
            if (!byKey.has(parent)) continue;
            totals.set(parent, totals.get(parent) + totals.get(key));
            remaining.set(parent, remaining.get(parent) - 1);
            if (remaining.get(parent) === 0) pending.push(parent);
        }
        function legacyCount(rootKey) {
            let count = 0;
            const seen = new Set(),
                queue = [rootKey];
            while (queue.length) {
                const key = queue.pop();
                if (seen.has(key)) continue;
                seen.add(key);
                for (const child of children.get(key) || []) {
                    count += weight(child);
                    queue.push(String(child.key || ""));
                }
            }
            return count;
        }
        return (key) => {
            key = String(key);
            // Malformed cycles/duplicate IDs keep the old cycle-safe counting
            // semantics; they are not repaired or silently written to storage.
            return resolved.has(key) ? totals.get(key) - weight(byKey.get(key)) : legacyCount(key);
        };
    }
    root.AlekrythaeInventoryPeople = Object.freeze({ create });
})(window);
