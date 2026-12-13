// Frozen R216 bridge methods before catalog extraction; benchmark/regression fixture only.
({
    listJoAEntities() {
        const records = allJourneyEntityRecords().filter(
            (record) =>
                (record.type === "character" && !record.entity?.__special && !record.entity?.__location) ||
                record.type === "location",
        );
        const game = normalizeGameRuntime(),
            map = __alekGetInfiniteMapState(),
            resolvedGroups = __alekCollectJoATravelGroups(game, map),
            travelGroupKeys = new Set(resolvedGroups.groups.map((group) => `group:${String(group?.id || "")}`));
        const allowed = new Set([...records.map((record) => String(record.key)), ...travelGroupKeys]);
        return __alekSafeClone(
            records
                .map((record) => {
                    const item = joaRecordPayload(record);
                    if (!item) return null;
                    const parent = allowed.has(String(item.parentKey || "")) ? String(item.parentKey) : "root";
                    const rawTitle = String(record.entity.title || "").trim();
                    const cleanTitle = /^(varlık|karakter|varlık\s*\/\s*yaratık)$/i.test(rawTitle) ? "" : rawTitle;
                    // Ünvan alanı kullanıcı verisidir: Yolcu1 / Yolcu 23 gibi değerler
                    // otomatik tür etiketi sanılıp kısaltılmaz. Yalnız boş alan varsayılan olur.
                    const subtitle =
                        cleanTitle ||
                        String(record.entity.className || "").trim() ||
                        (record.type === "location" ? "Mekân" : "Yolcu");
                    return {
                        ...item,
                        parentKey: parent,
                        childrenCount: records.filter(
                            (child) => String(entityContainerKey(child.entity, child.type)) === String(record.key),
                        ).length,
                        isContainer: true,
                        name: String(item.name || (record.type === "location" ? "Mekân" : "Karakter")),
                        subtitle,
                        entityType: record.type === "location" ? "location" : "character",
                        accent: r23EntityAccent(record.entity, record.type),
                        worldDiameterM: record.type === "location" ? 5 : JOA_UNIT_DIAMETER_M,
                    };
                })
                .filter(Boolean)
                .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "tr")),
        );
    },
    listJoAInventoryEntities() {
        // PATCH46: Seyahat Grubu Mevcudat açısından Karakter/Mekân ile aynı kart
        // sözleşmesini kullanır. Tek farkı karakter kağıdının olmaması ve sağ tıkla
        // alt kümesini açmasıdır. Grup kartı Map yüzeyinden bağımsız olarak yaşar.
        const base = this.listJoAEntities(),
            game = normalizeGameRuntime(),
            state = __alekGetInfiniteMapState(),
            resolved = __alekCollectJoATravelGroups(game, state);
        const { groups, revision, tombstone } = resolved;
        try {
            window.__ALEK_JOA_INVENTORY_PROJECTION__ = {
                architectureRevision: Number(window.Alekrythae?.manifest?.architectureRevision) || 0,
                revision,
                tombstone,
                count: groups.length,
                sources: resolved.sources,
            };
        } catch (_) {}
        if (tombstone && groups.length === 0) return __alekSafeClone(base);
        const baseKeys = new Set(base.map((item) => String(item.key || ""))),
            groupKeys = new Set(groups.map((group) => `group:${String(group?.id || "")}`));
        const travel = groups.map((group, index) => {
            const id = String(group?.id || `travel-group-${index + 1}`),
                key = `group:${id}`,
                rawParent = String(group?.parentKey || "root"),
                parentKey =
                    rawParent === "root" || baseKeys.has(rawParent) || groupKeys.has(rawParent) ? rawParent : "root";
            return {
                key,
                id,
                type: "travel-group",
                groupId: id,
                groupNumber: __alekTravelGroupNumber(group, index),
                personCount: Math.max(0, Number(group?.personCount) || 0),
                name: __alekTravelGroupAutoName(group, index),
                title: "Seyahat Grubu",
                subtitle: "Seyahat Grubu",
                accent: "#71cde9",
                x: Number(group?.x) || 0,
                z: Number(group?.z) || 0,
                layerKey: __alekNormalizeWorldLayer(group?.layerKey),
                parentKey,
                order: Number(group?.order) || index,
                members: [...(Array.isArray(group?.members) ? group.members : [])],
                childrenCount: (Array.isArray(group?.members) ? group.members : []).length,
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
                speedUnit: JOA_TRAVEL_SPEED_UNIT,
                worldDiameterM: 3,
                travelGroupsRevision: revision,
            };
        });
        // Otomatik adın kişi sayısı gerçek Mevcudat hiyerarşisinden hesaplanır:
        // yalnız Karakter kartları sayılır, Mekân sayılmaz; ancak Mekân/başka kartların
        // içine gömülü Karakterler recursive olarak hesaba katılır.
        const combined = [...travel, ...base],
            children = new Map();
        for (const item of combined) {
            const parent = String(item?.parentKey || "root");
            if (!children.has(parent)) children.set(parent, []);
            children.get(parent).push(item);
        }
        const countPeople = (rootKey) => {
            let count = 0;
            const seen = new Set(),
                walk = (key) => {
                    if (seen.has(key)) return;
                    seen.add(key);
                    for (const child of children.get(key) || []) {
                        if (child?.isTravelGroup === true) {
                            walk(String(child.key || ""));
                            continue;
                        }
                        if (String(child?.entityType || child?.type || "") === "character") count++;
                        walk(String(child.key || ""));
                    }
                };
            walk(rootKey);
            return count;
        };
        travel.forEach((item, index) => {
            const count = countPeople(String(item.key));
            item.personCount = count;
            item.name = __alekTravelGroupAutoName(item, index, count);
            const source = groups.find((group) => String(group?.id || "") === String(item.groupId));
            if (source) {
                source.groupNumber = item.groupNumber;
                source.personCount = count;
                source.name = item.name;
            }
        });
        return __alekSafeClone([...travel, ...base]);
    },
});
