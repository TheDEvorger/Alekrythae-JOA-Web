(function (root) {
    "use strict";
    // Client copy of the server's card index (server/sync/access/records.js). It only lets the
    // application refuse an edit before making it; the server stays the authority.
    const COLLECTIONS = [
        ["characters", ["characters"], () => "character"],
        ["locations", ["locations"], () => "location"],
        ["groups", ["groups"], () => "group"],
        ["mounts", ["mounts"], () => "mount"],
        ["story", ["game", "entityCards"], (record) => String(record?.entityType || "")],
    ];
    const CONTAINER_KEY = /^[a-z]+:[^:]+$/;
    const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

    function listAt(doc, path) {
        let node = doc;
        for (const part of path) {
            if (!isObject(node)) return [];
            node = node[part];
        }
        return Array.isArray(node) ? node : [];
    }

    function parentKey(record, type) {
        const key = record?.containerKey;
        if (typeof key === "string") return key === "root" || CONTAINER_KEY.test(key) ? key : "root";
        const location = type === "location" ? record?.parentLocationId : record?.locationId;
        return location ? `location:${location}` : "root";
    }

    function buildIndex(docs) {
        const index = new Map();
        for (const [docKey, path, typeOf] of COLLECTIONS) {
            for (const record of listAt(docs?.[docKey], path)) {
                const id = record?.id;
                const type = typeOf(record);
                if ((typeof id !== "string" && typeof id !== "number") || !type) continue;
                index.set(`${type}:${id}`, { type, id: String(id), parent: parentKey(record, type), record });
            }
        }
        return index;
    }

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

    function subtree(index, keys) {
        const children = new Map();
        for (const [key, node] of index) {
            if (!children.has(node.parent)) children.set(node.parent, []);
            children.get(node.parent).push(key);
        }
        const result = new Set(keys.map(String));
        const pending = [...result];
        while (pending.length) for (const child of children.get(pending.pop()) || []) if (!result.has(child)) result.add(child), pending.push(child);
        return [...result];
    }

    const split = (key) => {
        const text = String(key || ""),
            at = text.indexOf(":");
        return at > 0 ? { type: text.slice(0, at), id: text.slice(at + 1) } : { type: "", id: "" };
    };

    root.JoaAccessRules = Object.freeze({ buildIndex, scopeOwner, subtree, split });
})(window);
