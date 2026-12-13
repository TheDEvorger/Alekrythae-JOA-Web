(function (root) {
    "use strict";
    const labels = {
        health: "can", arcanaReserve: "mana", mana: "mana", stamina: "takat", metanet: "metanet", current: "miktar", maximum: "üst sınır",
        name: "ad", surname: "soyad", title: "unvan", description: "anlatı", lore: "anlatı", age: "yaş", gender: "cinsiyet", race: "soy",
        className: "sınıf", storyRole: "hikâyedeki rol", storyUse: "hikâyedeki yeri", uniqueTraits: "ayırt edici özellikler", traits: "özellikler",
        chronicleText: "geçmiş", melezRaces: "melez soylar", stats: "nitelikler", customStats: "özel nitelikler", durability: "dayanıklılık",
        balance: "denge", capacity: "kapasite", potency: "kudret", agility: "çeviklik", mobility: "hareket kabiliyeti", comprehension: "kavrayış",
        focus: "odak", memory: "hafıza", will: "irade", control: "kontrol", productivity: "üretkenlik", absorption: "özümseme",
        deflection: "saptırma", protection: "koruma", impact: "etki", accuracy: "isabet", reach: "erişim", perception: "algı",
        sensitivity: "duyarlılık", awareness: "farkındalık", expression: "ifade", influence: "nüfuz", coordination: "eşgüdüm",
        qty: "adet", quantity: "adet", count: "adet", weight: "ağırlık", value: "değer", price: "bedel", type: "tür", subtype: "alt tür",
        exp: "deneyim", level: "seviye", skillTree: "yetenekler", journal: "günlük", quests: "görevler", tasks: "adımlar", desc: "açıklama",
        inventory: "eşyalar", envanter: "eşyalar", members: "üyeler", memberIds: "üyeler", characterIds: "üyeler", relationKeys: "bağlar",
        peopleCardId: "halk", speciesCardId: "tür", parentCharacterId: "bağlı kişi", locationId: "mekân", canonicalAlekrythaRace: "kanonik soy",
        isDead: "ölüm", isUnconscious: "bilinç", isImmortal: "ölümsüzlük", isLocked: "mühür", genderLocked: "cinsiyet mührü",
        isStaminaExhausted: "tükenmişlik", isMetanetCollapsed: "metanet çöküşü", isMain: "başkahramanlık", canTeleport: "ışınlanma",
        sealed: "hikâye mührü", body: "metin", content: "metin", text: "metin", story: "hikâye", category: "kategori", mainCat: "ana kategori",
        subCat: "alt kategori", startDate: "başlangıç", endDate: "bitiş", year: "yıl", month: "ay", day: "gün", hour: "saat", minute: "dakika",
        done: "tamamlanma", alekrythaeRace: "Alek’rythae soyu", outerRealmRace: "dış diyar soyu",
        fiziksel: "bedensel yetenekler", arcana: "enerji yönlendirme", dogustan: "doğuştan gelen yetenekler", meslek: "zanaat", groupType: "topluluk türü",
    };
    const skipped = new Set(["id", "key", "meta", "schemaVersion", "createdAt", "updatedAt", "lastRealTimestamp", "startConfiguredAt",
        "voiceProfile", "speechColor", "avatarCrop", "sheet", "sheetModules", "raceMode", "speciesListMode", "travelSpeed", "travelSpeedUnit",
        "jumpStrength", "visionRange", "visionUnit", "healthRecoveryPerHour", "manaRecoveryPerHour", "staminaRecoveryPerHour", "metanetRecoveryPerHour",
        "metanetDrainCarry", "travelStaminaCarryM", "recoveryCarry", "isSpatialContainer", "isLeafEntity", "systemManaged", "undeletable",
        "imageWidth", "imageHeight", "loreFingerprint", "loreEngineVersion", "loreEngineEdition", "loreAlphabetSize", "mvVoiceId", "entityType",
        "containerSection", "identityAccent", "canonicalAlekrythaRace", "canonicalAlekrythaRaceGroup", "isGroup", "date"]);
    const text = value => String(value ?? "").replace(/\r\n?/g, "\n").replace(/([\\`*_{}\[\]<>#|])/g, "\\$1");
    const label = key => labels[key] || "ek bilgi";
    const ignored = key => skipped.has(key) || String(key).startsWith("__");
    const quantity = item => Number(item?.qty ?? item?.quantity ?? item?.count ?? 1);
    const title = item => item?.title || [item?.name, item?.surname].filter(Boolean).join(" ") || item?.desc || "adı kaydedilmemiş kayıt";
    const join = values => values.filter(Boolean).join(", ");
    function value(item, context) {
        if (item == null || item === "") return "belirtilmemiş";
        if (typeof item === "boolean") return item ? "evet" : "hayır";
        if (typeof item === "number") return String(item);
        if (typeof item === "string") {
            if (/^(character|location|group|being|species|people|vehicle|mount|society|dynasty):/.test(item)) return text(context.resolve(item));
            if (/^(data:|https?:|Assets\/|Data\/|Games\/)/.test(item)) return "bir görsel";
            return text(item);
        }
        if (Array.isArray(item)) return item.length ? join(item.map(entry => value(entry, context))) : "yok";
        if (item.current != null && item.maximum != null) return `${item.current}/${item.maximum}`;
        return join(Object.entries(item).filter(([key, item]) => !ignored(key) && item != null && item !== "" &&
            !(Array.isArray(item) && !item.length)).map(([key, item]) => `${label(key)}: ${field(key, item, context)}`)) || "belirtilmemiş";
    }
    function details(record, context, excluded = []) {
        return Object.entries(record || {}).filter(([key, item]) => !ignored(key) && !excluded.includes(key) &&
            item != null && item !== "" && item !== false && !(Array.isArray(item) && !item.length))
            .map(([key, item]) => `${label(key)} ${field(key, item, context)}`).join("; ");
    }
    function field(key, item, context) {
        if (/Ids?$|Keys$/.test(key) && item) return Array.isArray(item) ? join(item.map(id => text(context.resolve(id)))) : text(context.resolve(item));
        return value(item, context);
    }
    const together = values => values.length < 2 ? values[0] || "" : values.slice(0, -1).join(", ") + " ve " + values.at(-1);
    function profile(record, context) {
        const out = [], identity = [];
        if (record.gender) identity.push(`${text(record.gender)} olarak tanınıyordu`);
        if (record.age != null && record.age !== "") identity.push(`${text(record.age)} yaşındaydı`);
        if (record.className) identity.push(`“${text(record.className)}” sınıfından biriydi`);
        if (identity.length) out.push(together(identity) + ".");
        const ancestry = [...new Set([record.race, record.alekrythaeRace, record.outerRealmRace,
            record.speciesCardId ? context.resolve(record.speciesCardId) : ""].filter(Boolean))];
        if (ancestry.length) out.push(`Soyu ${together(ancestry.map(item => `“${text(item)}”`))} ile anılıyordu.`);
        if (record.peopleCardId) out.push(`“${text(context.resolve(record.peopleCardId))}” halkına bağlıydı.`);
        const resources = [];
        for (const [key, noun] of [["health", "Canı"], ["arcanaReserve", "manası"], ["mana", "manası"], ["stamina", "takatı"], ["metanet", "metaneti"]]) {
            const pool = record[key];
            if (pool?.current != null) resources.push(`${noun} ${pool.current}${pool.maximum != null ? `/${pool.maximum}` : ""}`);
        }
        if (resources.length) out.push(together(resources) + " düzeyindeydi.");
        for (const skill of Object.values(record.skillTree || {}).flatMap(list => Array.isArray(list) ? list : [])) {
            if (!skill?.name && !skill?.title) continue;
            const description = skill.description || skill.desc || skill.lore || "";
            out.push(`Yetenekleri arasında “${text(skill.name || skill.title)}” yer alıyordu.` + (description ? ` ${text(description)}` : "") +
                (skill.exp != null ? Number(skill.exp) === 0 ? " Bu alanda henüz deneyim biriktirmemişti." : ` Bu alandaki deneyimi ${text(skill.exp)} idi.` : ""));
        }
        const possessive = { durability: "dayanıklılığı", balance: "dengesi", capacity: "kapasitesi", potency: "kudreti", agility: "çevikliği",
            mobility: "hareket kabiliyeti", comprehension: "kavrayışı", focus: "odağı", memory: "hafızası", will: "iradesi", control: "kontrolü",
            productivity: "üretkenliği", absorption: "özümsemesi", deflection: "saptırması", protection: "koruması", impact: "etkisi", accuracy: "isabeti",
            reach: "erişimi", perception: "algısı", sensitivity: "duyarlılığı", awareness: "farkındalığı", expression: "ifadesi", influence: "nüfuzu", coordination: "eşgüdümü" };
        const levels = new Map();
        for (const [key, score] of Object.entries(record.stats || {})) {
            if (!levels.has(score)) levels.set(score, []);
            levels.get(score).push(possessive[key] || label(key));
        }
        for (const [score, names] of levels) {
            const sentence = together(names);
            out.push(sentence[0].toLocaleUpperCase("tr") + sentence.slice(1) + ` ${text(score)} düzeyindeydi.`);
        }
        for (const key of ["storyRole", "storyUse", "uniqueTraits", "traits", "customStats"]) {
            if (record[key] && (!Array.isArray(record[key]) || record[key].length)) out.push(value(record[key], context));
        }
        if (record.canTeleport) out.push("Işınlanma yeteneğine sahipti.");
        if (record.isImmortal) out.push("Ölümsüzlük mührünü taşıyordu.");
        if (record.isDead) out.push("Artık hayatta değildi.");
        if (record.isUnconscious) out.push("Bilinci kapalıydı.");
        const excluded = ["name", "surname", "title", "lore", "description", "chronicleText", "containerKey", "inventory", "envanter", "journal", "quests",
            "avatar", "image", "gorevlerCats", "journalCats", "gender", "age", "className", "race", "alekrythaeRace", "outerRealmRace", "speciesCardId",
            "peopleCardId", "health", "arcanaReserve", "mana", "stamina", "metanet", "skillTree", "stats", "storyRole", "storyUse", "uniqueTraits", "traits",
            "customStats", "canTeleport", "isImmortal", "isDead", "isUnconscious"];
        const remaining = details(record, context, excluded);
        if (remaining) out.push(`Anlatıda ona dair ${remaining} bilgisi de yer alıyordu.`);
        return out.join("\n\n");
    }
    function quote(source) { return String(source || "").split("\n").map(line => `> ${text(line)}`).join("\n"); }
    root.AlekrythaeChronicleLanguage = Object.freeze({ text, label, ignored, quantity, title, value, field, details, profile, quote });
})(typeof window === "undefined" ? globalThis : window);
