(function (root) {
    "use strict";
    function project(base, { groups, revision, tombstone }, { normalizeLayer, speedUnit }) {
        if (tombstone && groups.length === 0) return base;
        const catalog = root.AlekrythaeTravelGroups;
        const allowed = new Set([
            ...base.map((item) => String(item.key || "")),
            ...groups.map((group) => `group:${String(group?.id || "")}`),
        ]);
        const travel = groups.map((group, index) => {
            const id = String(group?.id || `travel-group-${index + 1}`),
                parent = String(group?.parentKey || "root");
            const members = [...(Array.isArray(group?.members) ? group.members : [])];
            return {
                key: `group:${id}`,
                id,
                type: "travel-group",
                groupId: id,
                groupNumber: catalog.number(group, index),
                personCount: Math.max(0, Number(group?.personCount) || 0),
                name: catalog.name(group, index),
                title: "Seyahat Grubu",
                subtitle: "Seyahat Grubu",
                accent: "#71cde9",
                x: Number(group?.x) || 0,
                z: Number(group?.z) || 0,
                layerKey: normalizeLayer(group?.layerKey),
                parentKey: parent === "root" || allowed.has(parent) ? parent : "root",
                order: Number(group?.order) || index,
                members,
                childrenCount: members.length,
                isContainer: true,
                isTravelGroup: true,
                isCard: true,
                hasSheet: false,
                placedOnMap: group?.placedOnMap !== false,
                pinned: group?.pinned === true,
                entityType: "travel-group",
                isAdventureParty: false,
                undeletable: false,
                avatar: "",
                avatarCrop: null,
                gender: "",
                genderLocked: false,
                isImmortal: false,
                isLocked: false,
                isDead: false,
                sealActive: false,
                health: null,
                mana: null,
                stamina: null,
                metanet: null,
                description: "",
                storyRole: "",
                storyUse: "",
                visionRange: 0,
                travelSpeed: 0,
                speedUnit,
                worldDiameterM: 3,
                travelGroupsRevision: revision,
            };
        });
        const result = [...travel, ...base],
            countPeople = root.AlekrythaeInventoryPeople.create(result);
        travel.forEach((item, index) => {
            item.personCount = countPeople(item.key);
            item.name = catalog.name(item, index, item.personCount);
        });
        return result;
    }
    root.AlekrythaeInventoryGroups = Object.freeze({ project });
})(window);
