(function (root) {
    "use strict";
    // The legacy record payload still normalizes sheet/resource fields. These
    // effects and native/state access stay behind explicit injected operations.
    function create(port) {
        function read() {
            const records = port.records(),
                game = port.game(),
                map = port.map();
            const resolved = port.resolveGroups(game, map);
            return { resolved, base: root.AlekrythaeInventoryEntities.project(records, resolved.groups, port) };
        }
        return Object.freeze({
            listEntities() {
                return port.clone(read().base);
            },
            listInventory() {
                const { resolved, base } = read();
                port.onProjection(resolved);
                return port.clone(root.AlekrythaeInventoryGroups.project(base, resolved, port));
            },
        });
    }
    root.AlekrythaeInventoryCatalog = Object.freeze({ create });
})(window);
