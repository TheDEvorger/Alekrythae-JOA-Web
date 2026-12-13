(function (root) {
    "use strict";
    // Keeps an open sheet ("Kağıt") in step with the table. Other people's changes are installed
    // while it is open:
    //   - records whose content did not change keep their objects, because the sheet's handlers
    //     hold them (an edit made on a replaced copy would be lost);
    //   - the sheet is drawn again only when something it shows (the card and everything carried
    //     inside it) changed on the table, or when one of its editable records could not be kept;
    //   - its tab, scroll positions and the focused field with its caret stay where they were.
    const FIELD = "input,textarea,select,[contenteditable=''],[contenteditable='true']";
    // A sheet is two parts: the paper and the portrait with its vitals (Can/Mana/Takat/Metanet).
    const PARTS = ["#alekLegacyMainPanel > .character-detail-panel", "#activeAvatar"];
    const PART = PARTS.join(",");
    const DOMAINS = ["characters", "locations", "groups", "mounts", "story"];
    const R = () => root.JoaRevisions;

    // Part and child-index path of a node: the same markup drawn again has the same places.
    function placeOf(node) {
        const part = node?.closest?.(PART);
        if (!part) return null;
        const path = [];
        for (let current = node; current !== part; current = current.parentElement)
            path.unshift(Array.prototype.indexOf.call(current.parentElement.children, current));
        return { selector: PARTS.find((selector) => part.matches(selector)), path };
    }
    function nodeAt(place) {
        let node = place && document.querySelector(place.selector);
        for (const index of place?.path || []) node = node?.children?.[index] || null;
        return node || null;
    }

    // A field being edited is committed (blur fires its change handlers, the draft is published)
    // before the table's state is saved and read; its place is restored afterwards.
    function release(live) {
        const sheet = live.sheet?.();
        if (!sheet) return null;
        const field = document.activeElement;
        const place = field?.matches?.(FIELD) ? placeOf(field) : null;
        let focus = null;
        if (place) {
            const typed = typeof field.value === "string" && "defaultValue" in field && field.value !== field.defaultValue;
            focus = { key: sheet.key, id: field.id, place, value: field.value, typed };
            try {
                focus.start = field.selectionStart;
                focus.end = field.selectionEnd;
            } catch (_) {
                /* no caret in this field type */
            }
            field.blur();
        }
        root.AlekrythaeCharacterDraft?.flush?.(sheet.host);
        return focus;
    }

    function restoreFocus(focus) {
        if (root.__alekLiveSyncPort?.sheet?.()?.key !== focus.key) return;
        const byId = focus.id && document.getElementById(focus.id);
        const field = (byId?.closest?.(PART) && byId) || nodeAt(focus.place);
        const active = document.activeElement;
        if (!field?.matches?.(FIELD) || field.disabled || (active && active !== document.body && active !== field)) return;
        // A value typed but not yet applied (an Enter-to-apply field) survives a redraw.
        if (focus.typed && field.value !== focus.value && field.value === field.defaultValue) field.value = focus.value;
        field.focus({ preventScroll: true });
        try {
            if (typeof focus.start === "number") field.setSelectionRange(focus.start, focus.end);
        } catch (_) {
            /* no caret in this field type */
        }
    }

    function scrolls() {
        const list = [];
        for (const part of document.querySelectorAll(PART))
            for (const node of [part, ...part.querySelectorAll("*")])
                if (node.scrollTop || node.scrollLeft) list.push({ place: placeOf(node), top: node.scrollTop, left: node.scrollLeft });
        return list;
    }

    const frames = (count, run) => (count ? requestAnimationFrame(() => frames(count - 1, run)) : run());

    // What the sheet shows, per record key: the card and its whole content tree.
    function viewPrint(docs, key) {
        const rules = root.JoaAccessRules;
        const index = rules.buildIndex(docs);
        const keys = index.has(key) ? rules.subtree(index, [key]) : [key];
        return new Map(keys.map((k) => [k, JSON.stringify(index.get(k)?.record ?? null)]));
    }
    function differs(a, b) {
        if (a.size !== b.size) return true;
        for (const [key, value] of a) if (b.get(key) !== value) return true;
        return false;
    }
    // Server content around an update: installed documents before/after it, the rest as they are.
    function tableDocs(live, folder, documents, side) {
        const installed = new Map(documents.map((doc) => [doc.key, doc.data]));
        const records = live.records();
        const docs = {};
        let unknown = false;
        for (const key of DOMAINS) {
            if (!installed.has(key)) docs[key] = records[key];
            else if (side === "after") docs[key] = installed.get(key);
            else if (R().stored(folder, key) !== undefined) docs[key] = R().stored(folder, key);
            else unknown = true;
        }
        return { docs, unknown };
    }

    const printOf = (entity) => {
        try {
            return JSON.stringify(entity);
        } catch (_) {
            return undefined;
        }
    };

    // Called right before the documents are installed (synchronously with install and after()).
    function before(live, folder, documents) {
        const entities = new Map(live.entities().map((record) => [record.key, record.entity]));
        const prints = new Map([...entities].map(([key, entity]) => [key, printOf(entity)]));
        const sheet = live.sheet?.();
        if (!sheet?.key) return { entities, prints, sheet: null };
        const { docs, unknown } = tableDocs(live, folder, documents, "before");
        const print = unknown ? new Map() : viewPrint(docs, sheet.key);
        return { entities, prints, sheet: { ...sheet, unknown, print, existed: entities.has(sheet.key), scroll: scrolls() } };
    }

    function after(live, snapshot, folder, documents) {
        const keep = new Map();
        for (const record of live.entities()) {
            const old = snapshot.entities.get(record.key);
            if (old && old !== record.entity && snapshot.prints.get(record.key) === printOf(record.entity)) keep.set(record.entity, old);
        }
        live.adopt(keep);
        const view = snapshot.sheet;
        if (!view || live.sheet?.()?.key !== view.key) return { open: false };
        const now = new Map(live.entities().map((record) => [record.key, record.entity]));
        if (!now.has(view.key)) {
            live.reopenSheet();
            if (view.existed) root.Notice?.("Açık kağıttaki kart masadan kaldırıldı (silindi ya da Mahzen'e gönderildi).", 5200);
            return { open: false };
        }
        const print = viewPrint(tableDocs(live, folder, documents, "after").docs, view.key);
        const access = root.JoaAccess;
        const stale = [...print.keys()].some((key) => now.get(key) !== snapshot.entities.get(key) && (!access || access.canEdit(key)));
        if (!view.unknown && !differs(view.print, print) && !stale) return { open: true, redrawn: false };
        live.reopenSheet();
        frames(2, () => view.scroll.forEach((item) => nodeAt(item.place)?.scrollTo?.(item.left, item.top)));
        return { open: true, redrawn: true };
    }

    // Focus comes back once a redraw has been laid out.
    const settle = (focus) => focus && frames(2, () => restoreFocus(focus));

    root.JoaSheetRefresh = Object.freeze({ release, before, after, settle, FIELD, PART });
})(window);
