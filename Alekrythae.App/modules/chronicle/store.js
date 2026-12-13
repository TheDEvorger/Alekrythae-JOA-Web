(function (root) {
    "use strict";
    const domains = new Set(["story", "characters", "locations", "groups", "mounts", "forgotten", "special", "lore", "reverie"]);
    const pageKey = number => `chronicle_${String(number).padStart(8, "0")}`;
    const copy = value => root.AlekrythaeChronicleChanges.clone(value);
    const clockOf = story => copy(story?.game?.time || null);
    function validate(index) {
        if (index?.schemaVersion !== 1 || !Number.isSafeInteger(index.pages) || index.pages < 0 ||
            !Number.isSafeInteger(index.nextSequence) || index.nextSequence < 1 || index.pages >= index.nextSequence)
            throw new Error("Kronoloji dizini geçersiz veya sürümü desteklenmiyor.");
    }
    function create() {
        async function prepare({ documents, metadata, read, folder }) {
            const changed = documents.filter(doc => domains.has(doc.key));
            if (!changed.length) return documents;
            const stored = await read("chronicle");
            if (!stored.ok) throw new Error(stored.error || "Kronoloji okunamadı.");
            const index = stored.exists ? copy(stored.data) : { schemaVersion: 1, nextSequence: 1, pages: 0, folder };
            validate(index);
            const events = [], changes = [];
            let time = metadata.clock || null;
            if (!time) {
                const story = changed.find(doc => doc.key === "story")?.data || (await read("story"))?.data;
                time = clockOf(story);
            }
            if (!stored.exists) {
                const baseline = {};
                for (const key of domains) {
                    const old = await read(key);
                    if (!old.ok) throw new Error(old.error || `Kronoloji başlangıcı okunamadı: ${key}`);
                    if (old.exists) baseline[key] = old.data;
                }
                for (const message of baseline.story?.messages || []) {
                    const started = String(message.timeStartedAt || "").match(/(\d{1,2}):(\d{2,3}):(\d{2})$/);
                    const dated = Number.isFinite(Number(message.year)) && Number(message.month) >= 1 && Number(message.day) >= 1;
                    events.push({ kind: "legacy-dialogue", clock: dated ? { year: message.year, month: message.month, day: message.day,
                        hour: Number(started?.[1]) || 0, minute: Number(started?.[2]) || 0, second: Number(started?.[3]) || 0 } : null,
                        message: copy(message), recordedAt: message.createdAt || null,
                        summary: "Önceki kayıttan korunan Tavern konuşması." });
                }
                if (Object.keys(baseline).length) events.push({ kind: "baseline", clock: time, baseline,
                    summary: "Kronoloji kaydı başladı. Önceki durum korunmuştur; geçmişteki silinmiş işlemler geriye dönük üretilemez." });
            }
            for (const doc of changed) {
                const old = await read(doc.key);
                if (!old.ok) throw new Error(old.error || `Önceki kayıt okunamadı: ${doc.key}`);
                root.AlekrythaeChronicleChanges.diff(old.exists ? old.data : {}, doc.data, [doc.key], changes);
            }
            if (changes.length) events.push({ kind: "changes", clock: time, changes, summary: String(metadata.reason || "") });
            if (!events.length) return documents;
            const output = [...documents];
            let page = index.pages ? copy((await read(pageKey(index.pages))).data) : null;
            if (index.pages && (!page || !Array.isArray(page.events))) throw new Error("Kronoloji sayfası eksik.");
            let dirty = false;
            const publish = () => { if (dirty) output.push({ key: pageKey(index.pages), data: copy(page) }); };
            for (const event of events) {
                const next = { ...event, sequence: index.nextSequence++, recordedAt: event.recordedAt || new Date().toISOString() };
                if (!page || page.events.length >= 64 || JSON.stringify(page).length > 131072) {
                    if (page) publish();
                    index.pages++;
                    page = { schemaVersion: 1, events: [] }; dirty = false;
                }
                page.events.push(next); dirty = true;
            }
            publish();
            // The chronicle pages and the changed game documents share one SQLite commit.
            output.push({ key: "chronicle", data: index });
            return output;
        }
        async function* iterate(store, folder) {
            const index = await store.read(folder, "chronicle");
            if (!index.ok) throw new Error(index.error || "Kronoloji okunamadı.");
            if (!index.exists) return;
            validate(index.data);
            let previous = 0;
            for (let number = 1; number <= index.data.pages; number++) {
                const page = await store.read(folder, pageKey(number));
                if (!page.ok || !Array.isArray(page.data?.events)) throw new Error(`Kronoloji sayfası okunamadı: ${number}`);
                for (const event of page.data.events) {
                    if (!Number.isSafeInteger(event.sequence) || event.sequence !== previous + 1 || event.sequence >= index.data.nextSequence)
                        throw new Error(`Kronoloji olay sırası bozuk: ${number}`);
                    previous = event.sequence;
                    yield event;
                }
            }
            if (previous !== index.data.nextSequence - 1) throw new Error("Kronoloji tamamlanamadı; son olay eksik.");
        }
        async function readAll(store, folder) {
            const events = [];
            for await (const event of iterate(store, folder)) events.push(event);
            return events;
        }
        return Object.freeze({ prepare, readAll, iterate });
    }
    root.AlekrythaeChronicleStore = Object.freeze({ create });
})(typeof window === "undefined" ? globalThis : window);
