(function (root) {
    "use strict";
    // Locks the table page while the host cannot be reached (the host closed the table, the
    // tunnel or the network dropped) and after the session ended. Edits made then could not be
    // saved, so the page goes inert behind a notice instead of letting people type in vain.
    // An edit whose save failed stays unsaved in memory: when the same address answers again,
    // the page unlocks and saves it, and the server merges it as usual.
    const L = root.JoaLive,
        config = root.__JOA_WEB__;
    const GRACE_MS = 2000,
        PROBE_MS = 4000;
    const KEYS = ["keydown", "keyup", "keypress"];
    const CONTAINED = ["click", "dblclick", "auxclick", "contextmenu", "pointerdown", "pointerup", "mousedown", "mouseup",
        "touchstart", "touchend", "wheel", "dragstart", "drop"];
    const TEXT = {
        connection: {
            title: "Masayla bağlantı koptu",
            lead: "Host masayı kapattı ya da internet bağlantısı kesildi. Bağlantı yokken yapılan değişiklikler kaydedilemez; bu yüzden ekran kilitlendi.",
            back: "Bağlantı aynı adresle geri gelirse ekran kendiliğinden açılır ve kaydedilemeyen son değişikliğin o zaman gönderilir.",
            player: "Host masayı yeniden açtıysa adres değişmiştir: Anlatıcıdan yeni davet bağlantısını iste, aynı ad ve parolayla gir. Karakterin seni bekler.",
            master: "Masayı yeniden açtıysan yeni açılan sayfayla devam et ve oyunculara yeni davet bağlantısını gönder.",
            action: "Şimdi dene",
        },
        session: {
            title: "Masa oturumun kapandı",
            lead: "Anlatıcı parolanı sıfırlamış ya da oturumun sona ermiş olabilir. Bu sayfadaki değişiklikler artık kaydedilmez.",
            back: "Davet bağlantısını açıp adın ve parolanla yeniden gir; parolan sıfırlandıysa yeni bir parola belirlersin.",
            action: "Giriş sayfasına git",
        },
    };
    let mode = "",
        wasOnline = false,
        leaving = false,
        probing = false,
        lostAt = 0,
        graceTimer = 0,
        probeTimer = 0,
        tickTimer = 0,
        overlay = null,
        observer = null,
        focus = null;
    const inerted = [];

    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };
    const part = (name) => overlay.querySelector(`.joa-offline-${name}`);

    function build() {
        overlay = el("div", "joa-offline");
        overlay.hidden = true;
        overlay.setAttribute("role", "alertdialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.setAttribute("aria-labelledby", "joaOfflineTitle");
        const card = el("section", "joa-offline-card");
        const title = el("h2", "joa-offline-title");
        title.id = "joaOfflineTitle";
        const action = el("button", "joa-offline-action");
        action.type = "button";
        action.addEventListener("click", act);
        card.append(title, el("p", "joa-offline-lead"), el("p", "joa-offline-back"), el("p", "joa-offline-hint"), el("p", "joa-offline-state"), action);
        overlay.append(card);
        // Nothing that happens on the notice may reach the application's own listeners.
        for (const type of CONTAINED) overlay.addEventListener(type, (event) => event.stopPropagation());
        document.body.appendChild(overlay);
    }

    // The application keeps running behind the notice but takes no input: its top-level
    // elements become inert (no focus, no pointer) and focus comes back when it unlocks.
    function freeze() {
        const active = document.activeElement;
        focus = active && active !== document.body ? { node: active } : null;
        try {
            if (focus) Object.assign(focus, { start: active.selectionStart, end: active.selectionEnd });
        } catch (_) {
            /* no caret in this element */
        }
        for (const child of document.body.children) makeInert(child);
        observer = new MutationObserver((records) => {
            for (const record of records) for (const node of record.addedNodes) if (node instanceof Element) makeInert(node);
        });
        observer.observe(document.body, { childList: true });
    }
    function makeInert(node) {
        if (node === overlay || node.inert || node.tagName === "SCRIPT") return;
        node.inert = true;
        inerted.push(node);
    }
    function thaw() {
        observer?.disconnect();
        observer = null;
        for (const node of inerted.splice(0)) node.inert = false;
        const saved = focus;
        focus = null;
        // A redraw meanwhile (the Tavern after a resync) replaces the field: find it by id.
        const node = saved?.node?.isConnected ? saved.node : saved?.node?.id ? document.getElementById(saved.node.id) : null;
        if (typeof node?.focus !== "function") return;
        node.focus({ preventScroll: true });
        try {
            if (typeof saved.start === "number") node.setSelectionRange(saved.start, saved.end);
        } catch (_) {
            /* not a text field */
        }
    }

    function renderState() {
        const node = part("state");
        if (mode !== "connection") return void (node.textContent = "");
        const seconds = Math.max(0, Math.round((Date.now() - lostAt) / 1000));
        node.textContent = probing ? "Host'a ulaşılmaya çalışılıyor…" : `${seconds} sn'dir bağlantı yok · kendiliğinden yeniden deneniyor`;
    }
    function render() {
        const text = TEXT[mode];
        overlay.dataset.mode = mode;
        part("title").textContent = text.title;
        part("lead").textContent = text.lead;
        part("back").textContent = text.back;
        part("hint").textContent = mode === "connection" ? text[config.player.role === "master" ? "master" : "player"] : "";
        part("action").textContent = text.action;
        renderState();
    }

    function lock(next) {
        if (leaving || mode === "session" || mode === next) return;
        if (!overlay) build();
        if (!mode) freeze();
        mode = next;
        lostAt ||= Date.now();
        clearTimeout(graceTimer);
        clearInterval(tickTimer);
        clearTimeout(probeTimer);
        if (mode === "connection") {
            tickTimer = setInterval(renderState, 1000);
            probeTimer = setTimeout(probe, PROBE_MS);
        }
        render();
        overlay.hidden = false;
        part("action").focus({ preventScroll: true });
    }

    function unlock() {
        if (mode !== "connection") return;
        mode = "";
        lostAt = 0;
        clearInterval(tickTimer);
        clearTimeout(probeTimer);
        overlay.hidden = true;
        thaw();
        // Edits whose save failed while the host was away are still pending: save them now.
        const live = root.__alekLiveSyncPort;
        if (live?.ready?.()) void live.flush().catch((error) => console.warn("[joa] bekleyen değişiklik kaydedilemedi", error));
        root.JoaRemoteApply?.flushNow();
    }

    async function probe() {
        if (probing || mode !== "connection") return;
        clearTimeout(probeTimer);
        probing = true;
        renderState();
        try {
            const answer = await L.tableInfo();
            if (answer?.ok && L.status() === "online") return unlock();
            // The server-sent-events fallback gives up for good; the host is back, so start over.
            if (answer?.ok && L.status() === "offline") {
                await root.__alekLiveSyncPort?.flush?.().catch(() => undefined);
                return root.location.reload();
            }
        } finally {
            probing = false;
            if (mode === "connection") {
                renderState();
                probeTimer = setTimeout(probe, PROBE_MS);
            }
        }
    }

    function act() {
        if (mode === "session") root.location.assign(`/?masa=${encodeURIComponent(config.tableId)}`);
        else void probe();
    }

    // Shortcuts (K, T, F1, Escape…) must not reach the application while it is locked. Installed
    // before the application loads, so this capture listener runs ahead of all of its own.
    function blockKey(event) {
        if (!mode) return;
        event.stopImmediatePropagation();
        const browserKey = event.ctrlKey || event.metaKey || event.altKey || /^F(5|11|12)$/.test(event.key);
        if (event.type === "keydown" && !browserKey && !overlay?.contains(event.target)) event.preventDefault();
    }
    for (const type of KEYS) root.addEventListener(type, blockKey, true);

    L.on("status", (status) => {
        clearTimeout(graceTimer);
        if (status === "online") {
            wasOnline = true;
            if (mode === "connection") void probe();
            return;
        }
        if (!wasOnline || mode) return;
        lostAt ||= Date.now();
        // A short reconnect (a proxy recycling the socket) passes without a notice.
        graceTimer = setTimeout(() => L.status() !== "online" && lock("connection"), GRACE_MS);
    });
    root.addEventListener("joa:host-unreachable", () => lock("connection"));
    root.addEventListener("joa:host-reachable", () => mode === "connection" && L.status() === "online" && unlock());
    root.addEventListener("joa:session-lost", () => lock("session"));
    // Requests cut short by leaving the page are not a lost host.
    for (const type of ["beforeunload", "pagehide"])
        root.addEventListener(type, () => {
            leaving = true;
            setTimeout(() => (leaving = false), 3000);
        });

    root.JoaConnectionLock = Object.freeze({ mode: () => mode });
})(window);
