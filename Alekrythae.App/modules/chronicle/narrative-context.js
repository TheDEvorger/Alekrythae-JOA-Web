(function (root) {
    "use strict";
    const collections = { characters: "character", locations: "location", groups: "group", mounts: "mount", specialCharacters: "special", entityCards: "being" };
    const token = value => String(value).match(/^(.*?)\s*\[([^\]]+)\]$/);
    const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
    const name = value => [value?.name, value?.surname].filter(Boolean).join(" ") || value?.title || value?.desc || "";
    function create() {
        const records = new Map(), names = new Map();
        let messages = [];
        function remember(type, value) {
            if (!value || value.id == null) return;
            const key = `${value.entityType || type}:${value.id}`;
            records.set(key, clone(value)); if (name(value)) names.set(key, name(value));
        }
        function scan(value, depth = 0) {
            if (!value || typeof value !== "object" || depth > 4) return;
            for (const [key, item] of Object.entries(value)) {
                if (key === "messages" && Array.isArray(item)) messages = clone(item);
                else if (collections[key] && Array.isArray(item)) item.forEach(record => remember(collections[key], record));
                else if (["story", "game", "characters", "locations", "groups", "mounts", "special"].includes(key)) scan(item, depth + 1);
            }
        }
        function info(change) {
            const path = change.path || [];
            let index = path.findIndex((part, i) => i > 0 && collections[path[i - 1]] && token(part));
            if (index < 0) return { path, tail: path, record: null, actor: "", key: "", type: "" };
            const match = token(path[index]), type = collections[path[index - 1]];
            let key = `${type}:${match[2]}`;
            if (!records.has(key) && type === "being") key = [...records.keys()].find(key => key.endsWith(`:${match[2]}`)) || key;
            const record = records.get(key), actor = name(record) || match[1].trim() || "Adı kaydedilmemiş kişi";
            return { path, tail: path.slice(index + 1), record, actor, key, type };
        }
        function child(object, part, next) {
            if (Array.isArray(object)) {
                const match = token(part);
                if (match) return object.find(item => String(item?.id ?? item?.key) === match[2]);
                return object[Math.max(0, Number(part) - 1)];
            }
            if (object && typeof object === "object") return object[part];
            return next;
        }
        function entry(change, level = -1) {
            const found = info(change), parts = found.tail;
            let value = found.record;
            for (const part of parts.slice(0, level)) value = child(value, part);
            return value;
        }
        function apply(change) {
            const messageIndex = change.path.indexOf("messages");
            if (messageIndex >= 0) {
                const tail = change.path.slice(messageIndex + 1);
                if (!tail.length) { messages = clone(change.after || []); return; }
                const match = token(tail[0]), index = match ? messages.findIndex(item => String(item.id) === match[2]) : Number(tail[0]) - 1;
                if (tail.length === 1) {
                    if (change.action === "delete") { if (index >= 0) messages.splice(index, 1); }
                    else if (index >= 0) messages[index] = clone(change.after);
                    else messages.push(clone(change.after));
                } else if (messages[index]) {
                    if (change.action === "delete") delete messages[index][tail.at(-1)];
                    else messages[index][tail.at(-1)] = clone(change.after);
                }
                return;
            }
            const found = info(change), tail = found.tail;
            if (!found.key) { if (change.after && typeof change.after === "object") scan({ [change.path.at(-1)]: change.after }); return; }
            if (!tail.length) {
                if (change.action === "delete") { names.set(found.key, found.actor); records.delete(found.key); }
                else if (change.after) { records.set(found.key, clone(change.after)); names.set(found.key, name(change.after) || found.actor); }
                return;
            }
            let object = records.get(found.key);
            if (!object) { object = { name: found.actor }; records.set(found.key, object); }
            for (let i = 0; i < tail.length - 1; i++) {
                const part = tail[i]; let value = child(object, part);
                if (!value || typeof value !== "object") {
                    value = token(tail[i + 1]) || /^\d+$/.test(tail[i + 1]) ? [] : {};
                    if (Array.isArray(object)) {
                        const match = token(part), position = match ? object.length : Math.max(0, Number(part) - 1);
                        if (match) value.id = match[2]; object[position] = value;
                    } else object[part] = value;
                }
                object = value;
            }
            const last = tail.at(-1);
            if (Array.isArray(object)) {
                const match = token(last), index = match ? object.findIndex(item => String(item?.id ?? item?.key) === match[2]) : Number(last) - 1;
                if (change.action === "delete") { if (index >= 0) object.splice(index, 1); }
                else if (index >= 0) object[index] = clone(change.after);
                else object.push(clone(change.after));
            } else if (change.action === "delete") delete object[last];
            else object[last] = clone(change.after);
            const record = records.get(found.key); if (name(record)) names.set(found.key, name(record));
        }
        function prepare(event) {
            if (event.baseline) scan(event.baseline);
            for (const change of event.changes || []) {
                const found = info(change);
                if (found.key && !found.tail.length && change.before) remember(found.type, change.before);
                if (found.key && !found.tail.length && !change.before && change.after) remember(found.type, change.after);
                if (!found.key) scan({ [change.path.at(-1)]: change.after });
            }
        }
        function resolve(key) {
            if (!key || key === "root") return "ana topluluk";
            return names.get(String(key)) || [...names].find(([id]) => id.endsWith(`:${key}`))?.[1] || "adı kaydedilmemiş bir mevcudat";
        }
        const message = change => child(messages, change.path[change.path.indexOf("messages") + 1]);
        return { prepare, apply, info, entry, resolve, name, token, records, message };
    }
    root.AlekrythaeChronicleContext = Object.freeze({ create });
})(typeof window === "undefined" ? globalThis : window);
