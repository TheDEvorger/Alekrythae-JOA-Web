(function installTravelGroupCatalog(root) {
    "use strict";
    const layers = new Set(["surface", "sky", "underground", "cosmic"]);
    const sheetFields = ["avatar", "avatarCrop", "gender", "genderLocked", "isImmortal", "isLocked",
        "isDead", "sealActive", "health", "mana", "stamina", "metanet", "description", "lore",
        "storyRole", "storyUse", "visionRange", "visionUnit", "travelSpeed", "travelSpeedUnit", "speedUnit"];

    function number(group, index = 0) {
        const explicit = Number(group?.groupNumber);
        if (Number.isInteger(explicit) && explicit > 0) return explicit;
        const match = String(group?.name || "").match(/^Seyahat Grubu\s+(\d+)/i);
        return match ? Math.max(1, Number(match[1]) || 1) : Math.max(1, index + 1);
    }

    function name(group, index = 0, count = null) {
        const people = Math.max(0, Number(count === null ? group?.personCount : count) || 0);
        return `Seyahat Grubu ${number(group, index)} - ${people} Kişi`;
    }

    function normalize(groups) {
        return (Array.isArray(groups) ? groups : []).filter(Boolean).map((group, index) => {
            const result = {
                ...group, id: String(group.id || `travel-group-${index + 1}`),
                groupNumber: number(group, index), personCount: Math.max(0, Number(group.personCount) || 0),
                title: "Seyahat Grubu", subtitle: "Seyahat Grubu", x: Number(group.x) || 0, z: Number(group.z) || 0,
                layerKey: layers.has(String(group.layerKey)) ? String(group.layerKey) : "surface",
                parentKey: String(group.parentKey || "root"), order: Number(group.order) || index,
                members: [...new Set((Array.isArray(group.members) ? group.members : []).map(String).filter(Boolean))],
                placedOnMap: group.placedOnMap !== false, pinned: group.pinned === true, isCard: true, hasSheet: false
            };
            result.name = name(result, index, result.personCount);
            if (result.parentKey !== "root") result.placedOnMap = false;
            if (!result.placedOnMap) { delete result.x; delete result.z; }
            for (const field of sheetFields) delete result[field];
            return result;
        });
    }

    function collect(game, map, live, adventureId) {
        const source = map && typeof map === "object" ? map : {};
        const candidates = [
            {groups: game?.joaTravelGroups, revision: Number(game?.joaTravelGroupsRevision) || 0,
                tombstone: game?.joaTravelGroupsTombstone === true, source: "canonical", priority: 3},
            {groups: source.travelGroups, revision: Number(source.travelGroupsRevision) || 0,
                tombstone: source.travelGroupsTombstone === true, source: "map", priority: 1}
        ];
        if (live && String(live.adventureId || "") === String(adventureId || "")) {
            candidates.push({groups: live.groups, revision: Number(live.revision) || 0,
                tombstone: live.tombstone === true, source: "live", priority: 2});
        }
        for (const candidate of candidates) candidate.groups = normalize(candidate.groups);
        const meaningful = candidates.filter(candidate => candidate.revision > 0 || candidate.groups.length || candidate.tombstone);
        const winner = (meaningful.length ? meaningful : candidates).sort((a, b) =>
            b.revision - a.revision || b.priority - a.priority)[0];
        return {
            groups: winner.groups, revision: winner.revision,
            tombstone: winner.tombstone && winner.groups.length === 0,
            sources: candidates.map(candidate => ({source: candidate.source, revision: candidate.revision,
                count: candidate.groups.length, tombstone: candidate.tombstone, selected: candidate === winner}))
        };
    }

    root.AlekrythaeTravelGroups = Object.freeze({number, name, normalize, collect});
})(typeof window === "object" ? window : globalThis);
