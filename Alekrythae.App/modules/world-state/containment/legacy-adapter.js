(function installContainmentAdapter(root) {
    "use strict";
    const spatialFields = ["containerKey", "containerSection", "parentCharacterId", "parentLocationId",
        "locationId", "joaOrder", "updatedAt"];
    const sourceKey = item => item.type === "journey-character"
        ? `character:${item.sourceCharacterId}` : String(item.sourceEntityKey || item.key || "");

    function create(deps) {
        const rules = root.AlekrythaeContainment;
        let busy = false, idle = Promise.resolve(), releaseIdle = () => {};

        function nodes(game, map) {
            const positions = new Map();
            for (const entity of map.entities || []) positions.set(sourceKey(entity), entity);
            const records = deps.records().filter(record => ["character", "location"].includes(record.type));
            const result = records.map(record => ({
                key: record.key, parentKey: deps.parentOf(record.entity, record.type),
                diameter: root.AlekrythaeVehicleCards?.diameter(record.entity, record.type) ?? (record.type === "location" ? 5 : 1), isContainer: true,
                position: positions.get(record.key) || null, pinned: positions.get(record.key)?.pinned === true
            }));
            for (const group of game.joaTravelGroups || []) {
                result.push({key: `group:${group.id}`, parentKey: String(group.parentKey || "root"),
                    diameter: 3, isContainer: true, pinned: group.pinned === true,
                    position: group.placedOnMap === false ? null : group});
            }
            return result;
        }

        function prune(game, map) {
            const contained = new Set(nodes(game, map).filter(node => node.parentKey !== "root")
                .map(node => node.key));
            const hiddenKeys = new Set(contained);
            map.entities = (map.entities || []).filter(item => {
                if (!contained.has(sourceKey(item))) return true;
                hiddenKeys.add(String(item.key));
                return false;
            });
            map.activeTravelRoutes = (map.activeTravelRoutes || []).filter(route =>
                !hiddenKeys.has(String(route.key)) && !contained.has(String(route.sourceRecordKey || "")));
            for (const field of ["selectedEntityKey", "controlledEntityKey"]) {
                if (hiddenKeys.has(String(map[field]))) map[field] = "";
            }
        }

        function move(game, key, targetKey = "root", order = 0, options = {}) {
            const map = game.infiniteWorldMap || deps.getMap(), records = deps.records();
            const group = (game.joaTravelGroups || []).find(item => `group:${item.id}` === key);
            const record = records.find(item => item.key === key);
            const plan = rules.planMove(nodes(game, map), key, targetKey, options);
            if (!plan.ok) return plan;
            if (group) {
                group.parentKey = targetKey;
                group.order = Number(order) || Date.now();
                group.placedOnMap = !!plan.position && targetKey === "root";
                if (group.placedOnMap) Object.assign(group, plan.position);
                else { delete group.x; delete group.z; }
                group.updatedAt = new Date().toISOString();
            } else {
                if (!record || !deps.setParent(record.entity, record.type, targetKey)) {
                    return {ok: false, error: "Konteyner ilişkisi değiştirilemedi."};
                }
                record.entity.joaOrder = Number(order) || Date.now();
            }
            const affected = new Set(plan.affected);
            for (const childGroup of game.joaTravelGroups || []) {
                if (childGroup === group || !affected.has(`group:${childGroup.id}`)) continue;
                childGroup.placedOnMap = false;
                delete childGroup.x;
                delete childGroup.z;
            }
            const removed = (map.entities || []).filter(item => affected.has(sourceKey(item)));
            const worldKeys = new Set([...plan.affected, ...removed.map(item => item.key)]);
            const previous = removed.find(item => sourceKey(item) === key);
            map.entities = (map.entities || []).filter(item => !affected.has(sourceKey(item)));
            let entity = null;
            if (plan.position && !group) {
                const id = previous?.id || deps.makeId("map_entity");
                entity = {...previous, id, key: previous?.key || `joa-entity:${id}`, type: "joa-entity",
                    sourceEntityKey: key, ...plan.position, worldDiameterM: root.AlekrythaeVehicleCards?.diameter(record.entity, record.type) ?? (record.type === "location" ? 5 : 1),
                    pinned: previous?.pinned === true, createdAt: previous?.createdAt || new Date().toISOString(),
                    updatedAt: new Date().toISOString()};
                delete entity.sourceCharacterId;
                delete entity.__partyFollower;
                map.entities.push(entity);
            }
            map.activeTravelRoutes = (map.activeTravelRoutes || []).filter(route =>
                !worldKeys.has(String(route.key)) && !affected.has(String(route.sourceRecordKey || "")));
            for (const field of ["selectedEntityKey", "controlledEntityKey"]) {
                if (worldKeys.has(String(map[field]))) map[field] = "";
            }
            deps.rebuildMembers(game);
            return {ok: true, key, targetKey, isTravelGroup: !!group, groupId: String(group?.id || ""),
                entity: group ? {...group, key: `group:${group.id}`, groupId: group.id, isTravelGroup: true} : entity};
        }

        function capture(game) {
            const map = deps.getMap();
            const records = deps.records().map(({entity}) => ({entity,
                fields: Object.fromEntries(spatialFields.map(key => [key, entity[key]]))}));
            const groups = (game.joaTravelGroups || []).map(group => ({group, value: structuredClone(group)}));
            const pieceLayers = Object.entries(game.journey3d?.pieces || {})
                .map(([key, piece]) => [key, piece.layerKey]);
            const snapshot = structuredClone({entities: map.entities, activeTravelRoutes: map.activeTravelRoutes,
                selectedEntityKey: map.selectedEntityKey, controlledEntityKey: map.controlledEntityKey});
            return () => {
                for (const {entity, fields} of records) {
                    for (const [key, value] of Object.entries(fields)) {
                        if (value === undefined) delete entity[key]; else entity[key] = value;
                    }
                }
                for (const {group, value} of groups) {
                    for (const key of Object.keys(group)) if (!(key in value)) delete group[key];
                    Object.assign(group, value);
                }
                for (const [key, value] of Object.entries(snapshot)) {
                    if (value === undefined) delete game.infiniteWorldMap[key];
                    else game.infiniteWorldMap[key] = value;
                }
                for (const [key, layerKey] of pieceLayers) {
                    const piece = game.journey3d?.pieces?.[key];
                    if (!piece) continue;
                    if (layerKey === undefined) delete piece.layerKey; else piece.layerKey = layerKey;
                }
                game.joaTravelGroups = groups.map(item => item.group);
                deps.commitGroups(game, "container-rollback");
            };
        }

        async function run(game, mutate, captureExtra = () => () => {}) {
            if (busy) return {ok: false, error: "Önceki taşıma kaydediliyor."};
            busy = true;
            idle = new Promise(resolve => { releaseIdle = resolve; });
            let rollback, rollbackExtra, result, committed = false;
            try {
                rollback = capture(game);
                rollbackExtra = captureExtra();
                result = mutate();
                if (!result?.ok) { rollbackExtra(); rollback(); return result; }
                deps.commitGroups(game, "container-pending", {publish: false});
                if (await deps.save() !== true) throw new Error("Taşıma kaydedilemedi; önceki durum korundu.");
                committed = true;
                deps.commitGroups(game, "container-moved", {increment: false});
                return result;
            } catch (error) {
                if (committed) return {...result, notificationError: String(error?.message || error)};
                rollbackExtra?.();
                rollback?.();
                return {ok: false, error: String(error?.message || error)};
            } finally {
                busy = false;
                releaseIdle();
            }
        }

        const execute = (game, key, targetKey, order, options = {}) =>
            run(game, () => move(game, key, targetKey, order, options));
        const reparentRecord = (game, key, targetKey, order, sectionId) => run(game, () => {
            const record = deps.records().find(item => item.key === key);
            if (!record || !deps.setParent(record.entity, record.type, targetKey, {sectionId})) {
                return {ok: false, error: "Konteyner ilişkisi değiştirilemedi."};
            }
            record.entity.joaOrder = Number(order) || Date.now();
            deps.rebuildMembers(game);
            return {ok: true, key, targetKey};
        });
        return Object.freeze({move, execute, reparentRecord, run, nodes, prune, sourceKey,
            whenIdle: () => idle, get busy() { return busy; }});
    }

    root.AlekrythaeContainmentAdapter = Object.freeze({create});
})(typeof window === "object" ? window : globalThis);
