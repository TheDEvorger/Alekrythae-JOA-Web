(function (root) {
    "use strict";
    const compare = (a, b) =>
        Number(a.order) - Number(b.order) || String(a.name || "").localeCompare(String(b.name || ""), "tr");
    // A projection belongs to one read/render only. It never writes back to the
    // canonical cards or survives an adventure change as a cache.
    function create(source = []) {
        const keys = new Set(source.map((item) => String(item.key || "")));
        const groupKeys = new Set(source.filter((item) => item.isTravelGroup).map((item) => String(item.key || "")));
        const records = source
            .map((item, index) => {
                const parent = String(item.parentKey || "root");
                return {
                    ...item,
                    parentKey: parent === "root" || keys.has(parent) ? parent : "root",
                    order: Number(item.order) || index,
                    isCard: true,
                    hasSheet: item.isTravelGroup ? false : item.hasSheet !== false,
                };
            })
            .sort(compare);
        const byKey = new Map(),
            children = new Map();
        for (const item of records) {
            byKey.set(String(item.key), item);
            if (!children.has(item.parentKey)) children.set(item.parentKey, []);
            children.get(item.parentKey).push(item);
        }
        for (const item of records) item.childrenCount = children.get(String(item.key))?.length || 0;
        function* walk(parentKey, isOpen) {
            const seen = new Set([String(parentKey)]),
                pending = [];
            const addChildren = (key, depth) => {
                const list = children.get(key) || [];
                for (let index = list.length - 1; index >= 0; index--) pending.push({ item: list[index], depth });
            };
            addChildren(String(parentKey), 0);
            while (pending.length) {
                const entry = pending.pop(),
                    key = String(entry.item.key);
                if (seen.has(key)) continue;
                seen.add(key);
                yield entry;
                if (isOpen(key)) addChildren(key, entry.depth + 1);
            }
        }
        return {
            records,
            byKey,
            children,
            groupKeys,
            visible: (openNodes) => walk("root", (key) => openNodes.has(key)),
            descendants: (key) =>
                Array.from(
                    walk(key, () => true),
                    ({ item }) => item,
                ),
            wouldCycle: (sourceKey, targetKey) => wouldCycle(byKey, sourceKey, targetKey),
        };
    }
    function wouldCycle(byKey, sourceKey, targetKey) {
        const source = String(sourceKey || ""),
            seen = new Set();
        let cursor = String(targetKey || "root");
        while (cursor !== "root") {
            if (cursor === source || seen.has(cursor)) return true;
            seen.add(cursor);
            const item = byKey.get(cursor);
            if (!item) return false;
            cursor = String(item.parentKey || "root");
        }
        return false;
    }
    function mapPresence(visible = [], all = [], routes = []) {
        const bySource = new Map();
        // Keep Array.find's first-match rule and prefer visible layer pawns.
        for (const list of [visible, all])
            for (const entity of list) {
                const key = String(entity.sourceEntityKey || entity.key);
                if (!bySource.has(key)) bySource.set(key, entity);
            }
        return { bySource, running: new Set(routes.map((route) => String(route.key))) };
    }
    root.AlekrythaeInventoryTree = Object.freeze({ create, wouldCycle, mapPresence });
})(window);
