(function (root) {
    "use strict";
    function project(source, groups, { payload, parentOf, accent, unitDiameter }) {
        const records = source.filter(
            (record) =>
                (record.type === "character" && !record.entity?.__special && !record.entity?.__location) ||
                record.type === "location",
        );
        const allowed = new Set([
            ...records.map((record) => String(record.key)),
            ...groups.map((group) => `group:${String(group?.id || "")}`),
        ]);
        const children = new Map();
        for (const record of records) {
            const parent = String(parentOf(record.entity, record.type));
            children.set(parent, (children.get(parent) || 0) + 1);
        }
        return records
            .map((record) => {
                const childrenCount = children.get(String(record.key)) || 0;
                // The payload already accepts a count. Supplying it avoids its
                // legacy all-records scan, which used to be discarded below anyway.
                const item = payload(record, childrenCount);
                if (!item) return null;
                const rawTitle = String(record.entity.title || "").trim();
                const cleanTitle = /^(varlık|karakter|varlık\s*\/\s*yaratık)$/i.test(rawTitle) ? "" : rawTitle;
                const isLocation = record.type === "location",
                    isVehicle = item.isVehicle === true;
                return {
                    ...item,
                    parentKey: allowed.has(String(item.parentKey || "")) ? String(item.parentKey) : "root",
                    childrenCount,
                    isContainer: true,
                    name: String(item.name || (isLocation ? "Mekân" : "Karakter")),
                    subtitle:
                        cleanTitle || String(record.entity.className || "").trim() || (isLocation ? "Mekân" : "Yolcu"),
                    entityType: isVehicle ? "vehicle" : isLocation ? "location" : "character",
                    accent: accent(record.entity, record.type),
                    worldDiameterM: isVehicle ? 3 : isLocation ? 5 : unitDiameter,
                };
            })
            .filter(Boolean)
            .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "tr"));
    }
    root.AlekrythaeInventoryEntities = Object.freeze({ project });
})(window);
