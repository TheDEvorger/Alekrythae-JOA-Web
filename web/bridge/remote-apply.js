(function (root) {
    "use strict";
    // Brings other players' saves into this running application:
    //   1. wait while a modal is open or a form field (other than the Tavern composer) is in
    //      use, because those views hold references to records. An open sheet does not wait:
    //      JoaSheetRefresh keeps it current; only someone typing on it pauses the update briefly;
    //   2. save this tab's own pending edits first (the server merges them);
    //   3. read the fresh documents in one request, install them, redraw the sheet, Mevcudat
    //      or Tavern in place.
    const T = root.JoaTransport,
        R = root.JoaRevisions,
        L = root.JoaLive,
        Sheet = root.JoaSheetRefresh;
    const DOMAINS = new Set(["story", "characters", "locations", "groups", "mounts", "forgotten", "special"]);
    const TYPING_PAUSE_MS = 1600;
    const pending = new Map();
    const listeners = new Set();
    let registryPending = false,
        running = false,
        timer = 0,
        typedAt = 0,
        state = "synced";

    const port = () => root.__alekLiveSyncPort;
    const setState = (next) => {
        if (state === next) return;
        state = next;
        for (const listener of listeners) listener(state);
    };

    function mark(folder, keys) {
        if (!folder) return;
        if (!pending.has(folder)) pending.set(folder, new Set());
        for (const key of keys) if (DOMAINS.has(key)) pending.get(folder).add(key);
        schedule();
    }

    function schedule(delay = 60) {
        clearTimeout(timer);
        timer = setTimeout(run, delay);
    }

    for (const type of ["input", "keydown", "compositionupdate"])
        document.addEventListener(type, (event) => event.target?.matches?.(Sheet.FIELD) && (typedAt = Date.now()), true);

    function typingElsewhere() {
        const element = document.activeElement;
        if (!element || element === document.body) return false;
        const editable = element.matches?.("input,textarea,select") || element.isContentEditable;
        if (!editable || element.id === "tavernTextInput" || element.closest?.(".joa-table-panel")) return false;
        // On a sheet only someone actually typing holds the update; a caret left in a field does not.
        if (element.closest?.(Sheet.PART)) return Date.now() - typedAt < TYPING_PAUSE_MS;
        return true;
    }

    function captureComposer() {
        const composer = document.getElementById("tavernTextInput");
        if (!composer) return null;
        return { value: composer.value, focused: document.activeElement === composer, start: composer.selectionStart, end: composer.selectionEnd };
    }

    function restoreComposer(saved) {
        const composer = saved && document.getElementById("tavernTextInput");
        if (!composer) return;
        composer.value = saved.value;
        if (saved.focused) {
            composer.focus({ preventScroll: true });
            composer.setSelectionRange(saved.start, saved.end);
        }
    }

    async function render(live) {
        live.clock();
        if (root.__alekRefreshJoAWorld?.()) return;
        const composer = captureComposer();
        if (composer) root.__alekTavernSheetDraft = composer.value;
        if (live.tavern()) restoreComposer(composer);
        else delete root.__alekTavernSheetDraft;
    }

    async function readFresh(folder, keys) {
        const result = await root.__alekAPI("db.game.readBatch", { folder, keys });
        if (!result?.ok) throw new Error(result?.error || `Belgeler okunamadı: ${keys.join(", ")}`);
        return result.documents.filter((doc) => doc.exists).map(({ key, data, rev }) => ({ key, data, rev }));
    }

    async function applyFolder(live, folder, keys) {
        const focus = Sheet.release(live);
        try {
            for (let attempt = 0; attempt < 5; attempt++) {
                const documents = await readFresh(folder, keys);
                // Own edits made meanwhile are saved (and merged) first; if that produced a newer
                // revision of a document just read, read again instead of installing stale data.
                await live.flush();
                if (documents.some((doc) => R.latest(folder, doc.key) > doc.rev)) continue;
                // Through a tunnel the read and the save above take a second or more: someone may
                // have started typing meanwhile. Then this waits like run() does, until a pause.
                if (live.folder() !== folder || live.busy() || typingElsewhere()) return false;
                // From here to the redraw nothing awaits: no edit can land on a replaced record.
                const snapshot = Sheet.before(live, folder, documents);
                // The application normalizes what it installs; the stored copy stays as the server sent it.
                live.install(documents.map(({ key, data }) => ({ key, data: structuredClone(data) })));
                for (const doc of documents) {
                    R.setBase(folder, doc.key, doc.rev);
                    R.setStored(folder, doc.key, doc.data);
                }
                // An open sheet covers the surfaces; they are drawn fresh when it closes.
                if (Sheet.after(live, snapshot, folder, documents).open) live.clock();
                else await render(live);
                return true;
            }
            return false;
        } finally {
            Sheet.settle(focus);
        }
    }

    async function run() {
        const live = port();
        if (running || !live) return schedule(400);
        if (!registryPending && !pending.size) return setState("synced");
        if (!live.ready() || live.busy() || typingElsewhere()) {
            setState("waiting");
            return schedule(700);
        }
        running = true;
        let retry = 300;
        setState("applying");
        try {
            if (registryPending) {
                registryPending = false;
                const registry = await root.__alekAPI("db.registry.read", {});
                if (registry?.ok) live.registry(registry.data);
            }
            const folder = live.folder();
            const keys = [...(pending.get(folder) || [])];
            for (const other of [...pending.keys()]) if (other !== folder) pending.delete(other);
            if (keys.length) {
                pending.delete(folder);
                if (!(await applyFolder(live, folder, keys))) mark(folder, keys);
            }
        } catch (error) {
            console.warn("[joa] masadaki değişiklik uygulanamadı; yeniden denenecek", error);
            registryPending = true;
            retry = 2000;
        } finally {
            running = false;
            if (!registryPending && !pending.size) setState("synced");
            else schedule(retry);
        }
    }

    L.on("docs", (event) => {
        if (event.origin === T.clientId) return;
        const keys = event.changes.filter((change) => change.rev > R.base(event.folder, change.key)).map((change) => change.key);
        if (keys.length) mark(event.folder, keys);
    });
    L.on("registry", (event) => {
        if (event.origin === T.clientId && !event.imported) return;
        registryPending = true;
        schedule();
    });
    L.on("resync", () => {
        registryPending = true;
        mark(port()?.folder() || "", [...DOMAINS]);
    });
    L.on("adventures", (event) => {
        if (event.origin === T.clientId) return;
        if (port()?.folder() === event.folder) {
            root.Notice?.("Anlatıcı bu macerayı değiştirdi; masa yeniden açılıyor…", 6000);
            setTimeout(() => root.location.reload(), 2500);
        } else {
            registryPending = true;
            schedule();
        }
    });
    root.addEventListener("joa:documents-merged", (event) => mark(event.detail.folder, event.detail.keys));
    root.addEventListener("joa:registry-merged", () => {
        registryPending = true;
        schedule();
    });

    root.JoaRemoteApply = Object.freeze({
        state: () => state,
        onState: (listener) => (listeners.add(listener), () => listeners.delete(listener)),
        flushNow: () => schedule(0),
    });
})(window);
