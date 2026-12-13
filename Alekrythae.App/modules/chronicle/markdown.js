(function (root) {
    "use strict";
    const tuple = clock => ["year", "month", "day", "hour", "minute", "second"].map(key => Number(clock?.[key]) || 0);
    const compare = (a, b) => {
        const left = tuple(a), right = tuple(b);
        for (let index = 0; index < left.length; index++) if (left[index] !== right[index]) return left[index] - right[index];
        return 0;
    };
    const date = clock => clock ? `${clock.day}. gün · ${clock.month}. ay · ${clock.year}. yıl · ` +
        `${String(clock.hour || 0).padStart(2, "0")}:${String(clock.minute || 0).padStart(3, "0")}:${String(clock.second || 0).padStart(2, "0")}` : "Vakti bilinmeyen bir bölüm";
    function writer({ name, start = null, end = null }) {
        if (start && end && compare(start, end) > 0) throw new Error("Başlangıç bitişten sonra olamaz.");
        const context = root.AlekrythaeChronicleContext.create(), language = root.AlekrythaeChronicleLanguage;
        const entries = [];
        return {
            add(event) {
                // Context follows the atomic recording order, even when the initial clock was changed.
                // Only prose is retained; raw pages and their full before/after snapshots can be released.
                const selected = !(start && (!event.clock || compare(event.clock, start) < 0) ||
                    end && (!event.clock || compare(event.clock, end) > 0));
                if (!selected) {
                    context.prepare(event);
                    for (const change of event.changes || []) context.apply(change);
                    return;
                }
                const story = root.AlekrythaeChronicleNarrative.event(event, context);
                if (story) entries.push({ clock: event.clock, sequence: event.sequence, story });
            },
            finish() {
                entries.sort((a, b) => compare(a.clock, b.clock) || a.sequence - b.sequence);
                const parts = [`# ${language.text(name)} — Maceranın Hikâyesi\n\n` +
                    `${start ? date(start) : "En başından"} — ${end ? date(end) : "En son"}\n\n`];
                let heading = null;
                for (const entry of entries) {
                    const next = date(entry.clock);
                    if (next !== heading) { parts.push(`## ${next}\n\n`); heading = next; }
                    parts.push(entry.story + "\n\n");
                }
                if (!entries.length) parts.push("Bu zaman aralığından anlatılacak bir olay kalmamıştı.\n");
                return parts;
            },
        };
    }
    function render(options) {
        const output = writer(options);
        for (const event of [...options.events].sort((a, b) => a.sequence - b.sequence)) output.add(event);
        return output.finish().join("");
    }
    async function renderParts(options, { current = () => true, progress = () => {}, yieldWork = () =>
        new Promise(resolve => setTimeout(resolve, 0)) } = {}) {
        const output = writer(options); let count = 0;
        for await (const event of options.events) {
            if (!current()) throw new Error("Macera değişti; dışa aktarım iptal edildi.");
            output.add(event);
            if (++count % 32 === 0) { progress(count); await yieldWork(); }
        }
        if (!current()) throw new Error("Macera değişti; dışa aktarım iptal edildi.");
        progress(count); return output.finish();
    }
    root.AlekrythaeChronicleMarkdown = Object.freeze({ render, renderParts, compare, date });
})(typeof window === "undefined" ? globalThis : window);
