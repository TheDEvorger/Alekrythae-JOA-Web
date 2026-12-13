(function (root) {
    "use strict";
    const language = () => root.AlekrythaeChronicleLanguage;
    const pools = new Set(["health", "arcanaReserve", "mana", "stamina", "metanet"]);
    const inventory = new Set(["envanter", "inventory"]);
    const notes = new Set(["journal", "quests", "gorevler"]);
    const empty = value => value == null || value === "" || Array.isArray(value) && !value.length ||
        typeof value === "object" && !Object.keys(value).length;
    function dialogue(message, deleted = false) {
        const l = language(); if (!message || typeof message !== "object") return "";
        const speaker = l.text(message.speakerName || "Adı kaydedilmemiş konuşmacı");
        const out = [`${speaker}${deleted ? " adına aktarılmış şu sözler anlatıdan çıkarıldı" : " söze girdi"}:`];
        if (message.text) out.push(l.quote(message.text));
        if (message.loreText && message.loreText !== message.text) out.push("Sözler eski dilde de aktarıldı:", l.quote(message.loreText));
        if (message.imageData) out.push(`![Sözlere eşlik eden görsel](${message.imageData})`);
        return out.length > 1 ? out.join("\n\n") : "";
    }
    function taskDescription(task, index) { return language().text(task?.desc || task?.title || `${index + 1}. adım`); }
    function note(record, actor, kind, context, deleted = false) {
        const l = language(), title = l.text(l.title(record));
        const opening = deleted ? kind === "journal" ? `${actor} tarafından günlüğe düşülen “${title}” notu anlatıdan çıkarıldı.` :
            `${actor} için kayda geçmiş “${title}” görevi hikâyeden çıkarıldı.` :
            kind === "journal" ? `${actor}, günlüğüne “${title}” başlıklı bir not düştü.` : `${actor} için yeni bir görev belirdi: “${title}”.`;
        const out = [opening];
        if (record.lore || record.description || record.text) out.push(l.text(record.lore || record.description || record.text));
        (record.tasks || []).forEach((task, index) => out.push(`“${taskDescription(task, index)}” adımı ${task.done ? "tamamlanmıştı" : "henüz tamamlanmayı bekliyordu"}.`));
        const details = l.details(record, context, ["title", "name", "lore", "description", "text", "tasks"]);
        if (details) out.push(`Bu kaydın kapsamı şöyleydi: ${details}.`);
        return out.join("\n\n");
    }
    function items(before, after, actor, context) {
        const l = language(), old = Array.isArray(before) ? before : before ? [before] : [], next = Array.isArray(after) ? after : after ? [after] : [];
        const key = item => String(item.id ?? item.key ?? l.title(item)), left = new Map(old.map(item => [key(item), item]));
        const right = new Map(next.map(item => [key(item), item])), out = [];
        for (const id of new Set([...left.keys(), ...right.keys()])) {
            const a = left.get(id), b = right.get(id), delta = (b ? l.quantity(b) : 0) - (a ? l.quantity(a) : 0);
            const title = l.text(l.title(b || a));
            if (a && b && l.title(a) !== l.title(b)) out.push(`${actor} için “${l.text(l.title(a))}” eşyası artık “${title}” adıyla anılıyordu.`);
            if (delta > 0) out.push(`${actor}, ${delta} adet “${title}” edindi.`);
            if (delta < 0) out.push(`${actor} yanında taşıdığı ${-delta} adet “${title}” ile vedalaştı.`);
            const record = b || a, details = l.details(record, context, ["id", "title", "name", "qty", "quantity", "count", "image", "avatar"]);
            if (details && (delta || JSON.stringify(a) !== JSON.stringify(b))) out.push(`“${title}” şöyle betimleniyordu: ${details}.`);
        }
        return out.join("\n\n");
    }
    function introduce(record, type, context) {
        if (record?.canonicalAlekrythaRace || record?.canonicalAlekrythaRaceGroup) return "";
        const l = language(), actor = l.text(context.name(record) || "Adı kaydedilmemiş kişi");
        const out = [type === "location" ? `Hikâyede “${actor}” adlı bir mekân yerini aldı.` : `${actor} anlatıya katıldı.`];
        if (record.title && record.title !== context.name(record)) out.push(`“${l.text(record.title)}” unvanıyla anılıyordu.`);
        if (record.lore || record.description || record.chronicleText) out.push(l.text(record.lore || record.description || record.chronicleText));
        const description = l.profile(record, context);
        if (description) out.push(description);
        if (record.containerKey && record.containerKey !== "root") out.push(`${actor}, “${l.text(context.resolve(record.containerKey))}” içinde bulunuyordu.`);
        const bag = record.envanter || record.inventory; if (bag?.length) out.push(items([], bag, actor, context));
        for (const kind of ["journal", "quests"]) for (const entry of record[kind] || []) out.push(note(entry, actor, kind, context));
        return out.filter(Boolean).join("\n\n");
    }
    function resource(change, found, context) {
        const l = language(), [pool] = found.tail, actor = l.text(found.actor), label = l.label(pool);
        if (found.tail.length === 1) {
            const out = [], a = change.before, b = change.after;
            if (a?.current !== b?.current) out.push(resource({ ...change, before: a?.current, after: b?.current }, { ...found, tail: [pool, "current"] }, context));
            if (a?.maximum !== b?.maximum) out.push(resource({ ...change, before: a?.maximum, after: b?.maximum }, { ...found, tail: [pool, "maximum"] }, context));
            return out.filter(Boolean).join(" ");
        }
        if (!["current", "maximum"].includes(found.tail.at(-1))) return "";
        if (found.tail.at(-1) === "maximum") return `${actor} için ${label} sınırı ${l.value(change.before, context)} değerinden ${l.value(change.after, context)} değerine değişti.`;
        const before = Number(change.before), after = Number(change.after), difference = after - before;
        if (!Number.isFinite(after)) return "";
        if (change.before == null) return `${actor} için ${label} ${after} düzeyindeydi.`;
        const effect = `${Math.abs(difference)} ${label} ${difference < 0 ? pool === "health" ? "kaybetti" : "yitirdi" : "kazandı"}`;
        const remaining = { health: "canı", arcanaReserve: "manası", mana: "manası", stamina: "takatı", metanet: "metaneti" }[pool];
        return difference ? `${actor}, ${effect}; ${remaining} artık ${after} idi.` : "";
    }
    function collection(change, found, context) {
        const l = language(), actor = l.text(found.actor), kind = found.tail[0], last = found.tail.at(-1);
        const entry = context.entry(change), titleToken = context.token(found.tail[1] || "");
        const heading = l.text(entry?.title || titleToken?.[1] || (kind === "journal" ? "günlük" : "görev"));
        if (found.tail.length === 1 || found.tail.length === 2 && !found.tail.includes("tasks")) {
            const old = Array.isArray(change.before) ? change.before : change.before ? [change.before] : [];
            const next = Array.isArray(change.after) ? change.after : change.after ? [change.after] : [];
            const left = new Map(old.map(item => [String(item.id ?? l.title(item)), item])), right = new Map(next.map(item => [String(item.id ?? l.title(item)), item]));
            return [...new Set([...left.keys(), ...right.keys()])].map(id => {
                const a = left.get(id), b = right.get(id);
                if (!a) return note(b, actor, kind, context);
                if (!b) return note(a, actor, kind, context, true);
                if (JSON.stringify(a) !== JSON.stringify(b)) return `${actor}, “${l.text(l.title(b))}” kaydını yeniden kaleme aldı.\n\n${note(b, actor, kind, context)}`;
                return "";
            }).filter(Boolean).join("\n\n");
        }
        if (last === "done") {
            const task = context.entry(change), title = l.text(context.entry(change, -3)?.title || titleToken?.[1] || "görev");
            const description = l.text(task?.desc || task?.title || `${found.tail.at(-2)}. adım`);
            return change.after ? `${actor}, “${title}” yolundaki “${description}” adımını tamamladı.` :
                `${actor}, “${title}” yolundaki “${description}” adımını yeniden tamamlanması gerekenler arasına aldı.`;
        }
        if (last === "tasks") {
            const before = change.before || [], after = change.after || [], out = [], used = new Set();
            after.forEach((task, index) => {
                const previous = before.findIndex((old, i) => !used.has(i) &&
                    (task.id != null ? task.id === old.id : (task.desc || task.title) === (old.desc || old.title)));
                if (previous < 0) out.push(`${actor}, “${heading}” görevine yeni bir adım ekledi: “${taskDescription(task, index)}”.`);
                else {
                    used.add(previous);
                    if (!!before[previous].done !== !!task.done) out.push(`${actor}, “${heading}” yolundaki “${taskDescription(task, index)}” adımını ` +
                        (task.done ? "tamamladı." : "yeniden tamamlanması gerekenler arasına aldı."));
                }
            });
            before.forEach((task, index) => {
                if (!used.has(index)) out.push(`${actor}, “${heading}” görevinden “${taskDescription(task, index)}” adımını çıkardı.`);
            });
            if (!out.length && before.length !== after.length) out.push(`${actor} için “${heading}” görevinin adımları yeniden düzenlendi. ` +
                `Daha önce ${l.value(before, context)} iken geriye ${l.value(after, context)} kaldı.`);
            return out.join("\n\n");
        }
        if (["lore", "text", "description", "content", "body"].includes(last)) return `${actor}, “${heading}” kaydındaki sözleri yeniden yazdı.\n\n` +
            `Daha önce şöyle yazmıştı:\n\n${l.quote(change.before)}\n\nArtık şu sözler yerini aldı:\n\n${l.quote(change.after)}`;
        return `${actor} için “${heading}” kaydının ${l.label(last)} bilgisi ${l.value(change.before, context)} iken ${l.value(change.after, context)} oldu.`;
    }
    function narrate(change, context) {
        const l = language(), found = context.info(change), actor = l.text(found.actor), last = change.path.at(-1);
        if (change.path.some(key => l.ignored(key)) || ["calendar", "settings", "ui", "gorevlerCats", "journalCats"].some(key => change.path.includes(key))) return "";
        if (empty(change.before) && empty(change.after)) return "";
        if (change.path.includes("messages")) {
            if (Array.isArray(change.after) || Array.isArray(change.before)) {
                const a = change.before || [], b = change.after || [], used = new Set(), out = [];
                for (const message of b) {
                    const previous = a.findIndex((old, i) => !used.has(i) && (message.id != null ? old.id === message.id :
                        old.speakerName === message.speakerName && old.text === message.text && old.loreText === message.loreText));
                    if (previous < 0) out.push(dialogue(message));
                    else {
                        used.add(previous);
                        if (JSON.stringify(a[previous]) !== JSON.stringify(message)) out.push(dialogue(message));
                    }
                }
                a.forEach((message, index) => { if (!used.has(index)) out.push(dialogue(message, true)); });
                return out.filter(Boolean).join("\n\n");
            }
            if (change.after?.speakerName || change.before?.speakerName) return dialogue(change.after || change.before, change.action === "delete");
            if (["text", "loreText"].includes(last)) {
                const message = context.message(change);
                return message ? `${l.text(message.speakerName || "Konuşmacı")}, sözlerini yeniden kaleme aldı.\n\n` +
                    dialogue({ ...message, [last]: change.after }) : `Tavernada aktarılmış sözler yeniden kaleme alındı:\n\n${l.quote(change.after)}`;
            }
            return "";
        }
        if (!found.key) {
            const type = { characters: "character", locations: "location", groups: "group", mounts: "mount", specialCharacters: "special", entityCards: "being" }[last];
            if (type && Array.isArray(change.after)) return change.after.map(record => introduce(record, type, context)).join("\n\n");
            if (last === "game" && change.after?.time?.startConfigured) return "Macera için başlangıç vakti belirlendi.";
            if (change.path.includes("time") && ["time", "year", "month", "day", "hour", "minute", "second"].includes(last))
                return context.configuring ? "Macera için başlangıç vakti belirlendi." : "Vakit ilerledi.";
            if (last === "speakerIds") {
                const a = change.before || [], b = change.after || [];
                return [...b.filter(id => !a.includes(id)).map(id => `${l.text(context.resolve(id))} taverna sohbetine katıldı.`),
                    ...a.filter(id => !b.includes(id)).map(id => `${l.text(context.resolve(id))} taverna sohbetinden ayrıldı.`)].join(" ");
            }
            return "";
        }
        if (!found.tail.length) return change.action === "delete" ? `${actor} bu bölümde anlatıdan ayrıldı.` : introduce(change.after, found.type, context);
        if (pools.has(found.tail[0])) return resource(change, found, context);
        if (notes.has(found.tail[0]) || found.tail[0] === "tasks" && last === "done") return collection(change, found, context);
        if (inventory.has(found.tail[0])) {
            if (["qty", "quantity", "count"].includes(last)) {
                const item = context.entry(change) || {}, a = { ...item, qty: change.before }, b = { ...item, qty: change.after };
                return items(a, b, actor, context);
            }
            if (found.tail.length > 2) return `${actor} için “${l.text(l.title(context.entry(change)))}” eşyasının ${l.label(last)} ` +
                `${l.field(last, change.before, context)} iken ${l.field(last, change.after, context)} oldu.`;
            return items(change.before, change.after, actor, context);
        }
        if (last === "containerKey") return `${actor}, “${l.text(context.resolve(change.before))}” içinden “${l.text(context.resolve(change.after))}” içine geçti.`;
        const states = { isDead: ["yaşamını yitirdi", "yeniden hayata döndü"], isUnconscious: ["bilincini yitirdi", "yeniden bilincine kavuştu"],
            isStaminaExhausted: ["tükenmiş düştü", "tükenmişlikten kurtuldu"], isMetanetCollapsed: ["metanet çöküşü yaşadı", "metanet çöküşünden kurtuldu"],
            isImmortal: ["ölümsüzlük mührüne kavuştu", "ölümsüzlük mührünü bıraktı"] };
        if (states[last]) {
            if (change.before == null && !change.after) return "";
            return `${actor} ${states[last][change.after ? 0 : 1]}.`;
        }
        if (["avatar", "image"].includes(last)) return `${actor} için ${change.after ? "yeni bir suret benimsendi" : "önceki suret geride bırakıldı"}.`;
        if (["name", "surname"].includes(last)) return `${actor} için kullanılan ${l.label(last)}, “${l.text(change.before)}” yerine “${l.text(change.after)}” oldu.`;
        if (last === "sıralama") return `${actor} çevresindeki topluluğun sırası değişti.`;
        if (empty(change.before) && empty(change.after)) return "";
        const subject = found.tail.map(key => context.token(key)?.[1] || l.label(key)).join(" ");
        return `${actor} için ${subject} ${l.field(last, change.before, context)} iken ${l.field(last, change.after, context)} oldu.`;
    }
    function event(event, context) {
        context.prepare(event);
        context.configuring = (event.changes || []).some(change => change.path.at(-1) === "startConfigured" && change.after === true ||
            change.path.at(-1) === "time" && change.after?.startConfigured === true);
        if (event.kind === "legacy-dialogue") return dialogue(event.message);
        if (event.kind === "baseline") return [...context.records.values()].map(record => introduce(record, record.entityType || "character", context)).join("\n\n");
        const out = [], seen = new Set();
        for (const change of event.changes || []) {
            const identity = JSON.stringify([change.path.map(key => key === "inventory" ? "envanter" : key === "image" ? "avatar" : key), change.before, change.after]);
            if (!seen.has(identity)) {
                const story = narrate(change, context);
                if (story && !out.includes(story)) out.push(story);
                seen.add(identity);
            }
            context.apply(change);
        }
        return out.join("\n\n");
    }
    root.AlekrythaeChronicleNarrative = Object.freeze({ event });
})(typeof window === "undefined" ? globalThis : window);
