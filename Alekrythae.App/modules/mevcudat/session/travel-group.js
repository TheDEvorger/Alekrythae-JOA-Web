(function (root) {
    "use strict";
    // G: a new Travel Group. Cards chosen with Ctrl + click are gathered into it as one team, and the group is set up
    // where they all were (their shared container) or at the root. Membership uses the ordinary card move, so the
    // containment rules (no cycles, valid containers) and the chronicle are the same as dragging each card in.
    const session = () => root.AlekrythaeMevcudatSession;
    function teamOf(tree, selected) {
        const picked = new Set([...selected].map(String).filter((key) => tree.byKey.has(key)));
        // A selected card inside another selected card travels with it; moving it on its own would split them.
        const insidePicked = (key) => {
            const seen = new Set();
            for (let parent = tree.byKey.get(key)?.parentKey; parent && parent !== "root" && !seen.has(parent); ) {
                if (picked.has(parent)) return true;
                seen.add(parent);
                parent = tree.byKey.get(parent)?.parentKey;
            }
            return false;
        };
        const members = tree.records.filter((item) => picked.has(String(item.key)) && !insidePicked(String(item.key)));
        const parents = new Set(members.map((item) => String(item.parentKey || "root")));
        return { members, parent: parents.size === 1 ? [...parents][0] : "root" };
    }
    async function gather(c, notice) {
        const owner = session().capture(c);
        if (!session().isCurrent(c, owner) || c.travelGroupInFlight || typeof c.bridge.createJoATravelGroup !== "function")
            return false;
        if (root.__alekTableAccess && !root.__alekTableAccess.allow("group")) return false;
        c.travelGroupInFlight = true;
        try {
            const { members, parent } = teamOf(c.inventoryProjection(), c.inventorySelected);
            const created = await c.bridge.createJoATravelGroup({ x: 0, z: 0, placedOnMap: false, order: Date.now() });
            if (!session().isCurrent(c, owner)) return false;
            if (!created?.id) {
                notice("Seyahat Grubu oluşturulamadı.");
                return false;
            }
            const key = `group:${created.id}`,
                label = `Seyahat Grubu ${created.groupNumber || ""}`.trim();
            if (parent !== "root") {
                const placed = await c.bridge.moveJoAInventoryNode(key, parent, Date.now());
                if (!session().isCurrent(c, owner)) return false;
                if (!placed) {
                    // Never pull the team out of its container into a group left at the root.
                    await c.bridge.removeJoATravelGroup?.(created.id);
                    notice("Seçili kartların bulunduğu yere seyahat grubu kurulamadı.");
                    return false;
                }
                c.openNodes.add(parent);
            }
            // Each move waits for its own save; show the new group (and that the team is coming) at once.
            c.openNodes.add(key);
            c.renderInventory();
            if (members.length > 1) notice(`${label} kuruldu · ${members.length} kart takım olarak toplanıyor…`);
            let moved = 0;
            for (const [index, item] of members.entries()) {
                if (await c.bridge.moveJoAInventoryNode(String(item.key), key, Date.now() + index)) moved++;
                if (!session().isCurrent(c, owner)) return false;
            }
            c.inventorySelected.clear();
            c.renderInventory();
            notice(members.length ? `${label} kuruldu · ${moved}/${members.length} kart takım olarak toplandı.`
                : `${label} kuruldu · kartları içine sürükleyebilir veya Ctrl + tık ile seçip G'ye basabilirsin.`);
            return true;
        } finally {
            c.travelGroupInFlight = false;
        }
    }
    root.AlekrythaeMevcudatTravelGroup = Object.freeze({ gather, teamOf });
})(window);
