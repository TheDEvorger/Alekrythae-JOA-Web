(function installContainmentRules(root) {
    "use strict";
    const layers = new Set(["surface", "sky", "underground", "cosmic"]);
    const fail = error => ({ok: false, error});
    const worldPosition = node => node?.position && layers.has(node.position.layerKey)
        && Number.isFinite(node.position.x) && Number.isFinite(node.position.z);

    function worldCarrier(nodes, key) {
        const byKey = new Map(nodes.map(node => [node.key, node]));
        const seen = new Set();
        let node = byKey.get(key);
        while (node) {
            if (seen.has(node.key)) return null;
            seen.add(node.key);
            if (node.parentKey === "root") return worldPosition(node) ? node : null;
            node = byKey.get(node.parentKey);
        }
        return null;
    }

    function descendants(nodes, source) {
        const children = new Map();
        for (const node of nodes) {
            if (!children.has(node.parentKey)) children.set(node.parentKey, []);
            children.get(node.parentKey).push(node.key);
        }
        const result = new Set([source]), pending = [source];
        while (pending.length) {
            for (const key of children.get(pending.pop()) || []) {
                if (result.has(key)) continue;
                result.add(key);
                pending.push(key);
            }
        }
        return result;
    }

    function ejectionPoint(nodes, carrier, child, canPlace = () => true) {
        let hash = 2166136261;
        for (const letter of child.key) hash = Math.imul(hash ^ letter.codePointAt(0), 16777619) >>> 0;
        const childRadius = Math.max(0.5, Number(child.diameter) / 2 || 0.5);
        const clearance = Math.max(0.5, Number(carrier.diameter) / 2 || 0.5) + childRadius + 0.25;
        const occupied = nodes.filter(node => node.key !== child.key && node.parentKey === "root"
            && worldPosition(node) && node.position.layerKey === carrier.position.layerKey);
        for (let attempt = 0; attempt < 128; attempt++) {
            const angle = ((hash % 360) + attempt * 137.507764) * Math.PI / 180;
            const radius = clearance + Math.floor(attempt / 16) * (childRadius * 2 + 0.5);
            const point = {
                x: carrier.position.x + Math.cos(angle) * radius,
                z: carrier.position.z + Math.sin(angle) * radius,
                layerKey: carrier.position.layerKey
            };
            if (!worldPosition({position: point}) || !canPlace(point, child)) continue;
            if (occupied.every(node => Math.hypot(node.position.x - point.x, node.position.z - point.z)
                >= childRadius + Math.max(0.5, Number(node.diameter) / 2 || 0.5) + 0.1)) return point;
        }
        return null;
    }

    function planMove(nodes, sourceKey, targetKey = "root", options = {}) {
        const byKey = new Map(nodes.map(node => [node.key, node]));
        const source = byKey.get(sourceKey), target = byKey.get(targetKey);
        if (!source || (targetKey !== "root" && (!target || target.isContainer === false))) {
            return fail("Mevcudat veya hedef konteyner bulunamadı.");
        }
        const affected = descendants(nodes, sourceKey);
        if (affected.has(targetKey)) return fail("Mevcudat kendi içine veya alt kümesine taşınamaz.");
        let cursor = target, seen = new Set();
        while (cursor && cursor.parentKey !== "root") {
            if (seen.has(cursor.key)) return fail("Hedef konteyner zinciri geçersiz.");
            seen.add(cursor.key);
            cursor = byKey.get(cursor.parentKey);
            if (!cursor) return fail("Hedef konteyner zinciri eksik.");
        }
        const changing = source.parentKey !== targetKey || !!options.point;
        if (changing && source.pinned) return fail("Sabit piyon taşınamaz. Önce sabitliği kaldır.");
        let position = source.position || null;
        if (targetKey !== "root") position = null;
        else if (options.point) {
            const point = options.point;
            if (!worldPosition({position: point})) return fail("Geçersiz dünya konumu.");
            position = {...point};
        } else if (source.parentKey !== "root") {
            const carrier = worldCarrier(nodes, source.parentKey);
            if (!carrier) {
                if (!options.allowUnplacedRoot) return fail("Taşıyıcı haritada değil. E ile bir çıkış noktası seç.");
                position = null;
            } else {
                position = ejectionPoint(nodes, carrier, source, options.canPlace);
                if (!position) return fail("Taşıyıcı çevresinde boş çıkış noktası yok. E ile nokta seç.");
            }
        }
        return {ok: true, sourceKey, targetKey, position, affected: Array.from(affected)};
    }

    root.AlekrythaeContainment = Object.freeze({planMove, worldCarrier, ejectionPoint, descendants});
})(typeof window === "object" ? window : globalThis);
