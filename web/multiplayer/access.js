(function (root) {
    "use strict";
    // Table permissions in the browser. Knows who owns which character in the open adventure and
    // answers the application's checks (window.__alekTableAccess.allow) before an edit is made:
    // players manage their own character and what it carries, the master everything else. The
    // server enforces the same rules and sends the stored state back for anything refused.
    const T = root.JoaTransport,
        L = root.JoaLive,
        R = root.JoaAccessRules,
        config = root.__JOA_WEB__;
    const me = String(config.player.id),
        master = config.player.role === "master";
    const listeners = new Set();
    let folder = "",
        owners = {},
        loaded = false,
        names = {},
        lastRefusal = 0;

    const notice = (text) => {
        try {
            root.Notice?.(text, 5200);
        } catch (_) {
            /* notices are a courtesy */
        }
        return false;
    };
    const port = () => root.__alekLiveSyncPort;
    const index = () => R.buildIndex(port()?.records?.() || {});
    const ownerOf = (key, idx = index()) => R.scopeOwner(idx, key, owners);
    const nameOf = (playerId) => (playerId === me ? "sen" : names[playerId] || "başka bir oyuncu");
    const ownsAny = () => Object.values(owners).includes(me);
    const directlyOwned = (key) => {
        const { type, id } = R.split(key);
        return type === "character" && owners[id] !== undefined;
    };
    const MASTER_ONLY = "Bunu yalnız Anlatıcı değiştirebilir. Sen kendi karakterini ve taşıdıklarını yönetirsin.";
    const theirs = (owner) => `Bu, ${nameOf(owner)} adlı oyuncunun karakterine ait; yalnız o değiştirebilir.`;

    const RULES = {
        create(type, containerKey) {
            if (master) return true;
            if (type === "character") return !ownsAny() || notice("Yeni karakterleri Anlatıcı açar; senin karakterin zaten var.");
            return ownerOf(containerKey) === me || notice("Yeni kartı yalnız kendi karakterinin içine ekleyebilirsin. Önce karakterinin içine gir.");
        },
        move(keys, target) {
            const idx = index();
            for (const key of keys) {
                const owner = ownerOf(key, idx);
                if (master) {
                    if (owner && owner !== me && !directlyOwned(key)) return notice(`${theirs(owner)} Sen yalnız içine yeni eşya bırakabilirsin.`);
                    continue;
                }
                if (owner !== me) return notice(MASTER_ONLY);
                if (!directlyOwned(key) && ownerOf(target, idx) !== me) return notice("Eşyalarını yalnız kendi karakterinin içinde taşıyabilirsin.");
            }
            return true;
        },
        archive(keys) {
            const idx = index();
            for (const key of R.subtree(idx, keys)) {
                const owner = ownerOf(key, idx);
                if (master) {
                    if (owner && owner !== me) return notice(`Bu seçimde ${nameOf(owner)} adlı oyuncunun karakteri ya da eşyası var; Mahzen'e gönderilemez.`);
                    continue;
                }
                if (owner !== me) return notice(MASTER_ONLY);
                if (directlyOwned(key)) return notice("Kendi karakterini Mahzen'e gönderemezsin; yalnız eşyalarını.");
            }
            return true;
        },
        time: () => master || notice("Oyun vaktini yalnız Anlatıcı ilerletir."),
        group: () => master || notice("Seyahat gruplarını yalnız Anlatıcı kurar ve dağıtır."),
        speak: (speaker) =>
            master || (speaker !== "meggy" && owners[String(speaker)] === me) ||
            notice(speaker === "meggy" ? "Meggy'yi Anlatıcı konuşturur." : "Tavern'de yalnız kendi karakterinle konuşabilirsin."),
        stage: (id) => master || owners[String(id)] === me || notice("Sahneye yalnız kendi karakterini çıkarabilirsin."),
        unsay: () => master || notice("Konuşma kayıtlarını yalnız Anlatıcı silebilir."),
        edit: (key) => canEdit(key) || notice(lockReason(key)),
    };

    function allow(action, ...args) {
        const rule = RULES[action];
        if (!rule) return true;
        try {
            return rule(...args) !== false;
        } catch (error) {
            console.warn("[joa] yetki denetimi", error);
            return true;
        }
    }

    function canEdit(key) {
        const owner = ownerOf(key);
        return master ? !owner || owner === me : owner === me;
    }

    function lockReason(key) {
        const owner = ownerOf(key);
        if (owner && owner !== me) return theirs(owner);
        return "Bu kartı yalnız Anlatıcı değiştirebilir.";
    }

    // ---- Read-only sheets: navigation stays, every edit is stopped before the sheet sees it.
    const NAV = ".tabBtn, #geriBtn, .joa-sheet-lock";
    const FIELD = "input, textarea, select, [contenteditable=''], [contenteditable='true']";
    const STOPPED = ["click", "dblclick", "auxclick", "contextmenu", "pointerdown", "mousedown", "touchstart", "dragstart", "drop", "paste", "cut", "beforeinput", "input", "change", "keydown"];
    const scrollable = (node) => {
        const style = node instanceof Element ? getComputedStyle(node) : null;
        return !!style && /(auto|scroll)/.test(style.overflowY + style.overflowX) && (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth);
    };
    function editingKey(event) {
        if (["Escape", "Tab"].includes(event.key)) return false;
        if (event.target?.closest?.(FIELD)) return true;
        return ["Enter", " ", "Delete", "Backspace"].includes(event.key) && !!event.target?.closest?.("button, [role='button'], summary, label");
    }
    function installGuard(panel) {
        if (panel.__joaAccessGuard) return;
        panel.__joaAccessGuard = true;
        const stop = (event) => {
            if (panel.dataset.joaLocked !== "true" || event.target?.closest?.(NAV)) return;
            if (event.type === "keydown" && !editingKey(event)) return;
            if ((event.type === "pointerdown" || event.type === "mousedown") && scrollable(event.target)) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.type === "click" || event.type === "keydown") flashLock(panel);
        };
        for (const type of STOPPED) panel.addEventListener(type, stop, true);
        panel.addEventListener("focusin", (event) => panel.dataset.joaLocked === "true" && event.target?.matches?.(FIELD) && event.target.blur(), true);
    }
    function flashLock(panel) {
        const badge = panel.querySelector(".joa-sheet-lock");
        if (!badge) return;
        badge.classList.remove("joa-sheet-lock-flash");
        void badge.offsetWidth;
        badge.classList.add("joa-sheet-lock-flash");
    }
    function applyLock(panel) {
        const key = panel.dataset.joaEntityKey || "";
        const locked = !!key && !canEdit(key);
        panel.dataset.joaLocked = locked ? "true" : "false";
        let badge = panel.querySelector(":scope > .joa-sheet-lock");
        if (!locked) return badge?.remove();
        if (!badge) {
            badge = document.createElement("div");
            badge.className = "joa-sheet-lock";
            panel.prepend(badge);
        }
        badge.textContent = `🔒 Yalnız görüntüleme · ${lockReason(key)}`;
    }
    function guardSheet(panel, key) {
        if (!(panel instanceof Element)) return;
        panel.dataset.joaEntityKey = String(key || "");
        installGuard(panel);
        applyLock(panel);
    }
    const refreshSheets = () => document.querySelectorAll("[data-joa-entity-key]").forEach(applyLock);

    // ---- Ownership state for the open adventure.
    function changed() {
        refreshSheets();
        for (const fn of listeners) fn();
    }
    async function load(next) {
        folder = next;
        loaded = false;
        if (!next) return changed();
        const result = await T.rpc("mp.characters.owners", { folder: next });
        if (folder !== next) return;
        owners = result?.ok ? result.owners || {} : {};
        loaded = true;
        changed();
    }
    async function loadNames() {
        const result = await T.rpc("mp.players.roster", {});
        if (result?.ok) names = Object.fromEntries(result.players.map((player) => [player.playerId, player.name]));
        changed();
    }
    function track() {
        const current = String(port()?.folder?.() || "");
        if (current !== folder) void load(current);
    }

    L.on("owners", (data) => {
        if (data?.folder !== folder) return;
        owners = data.owners || {};
        loaded = true;
        changed();
    });
    L.on("resync", () => void load(folder));
    L.on("presence", () => {
        if (L.presence().some((client) => !names[client.playerId])) void loadNames();
    });
    root.addEventListener("joa:character-claimed", (event) => {
        if (event.detail?.folder !== folder) return;
        owners = { ...owners, [String(event.detail.id)]: me };
        changed();
    });
    root.addEventListener("joa:changes-refused", () => {
        if (Date.now() - lastRefusal < 15000) return;
        lastRefusal = Date.now();
        notice("Yetkin olmayan değişiklikler masaya işlenmedi; ekran masadaki hâline döndü.");
    });
    setInterval(track, 700);
    void loadNames();

    const api = Object.freeze({
        allow, guardSheet, canEdit,
        me, isMaster: () => master, ready: () => loaded, folder: () => folder,
        owners: () => ({ ...owners }), ownsAny, nameOf,
        onChange: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
        reload: () => load(folder),
    });
    root.JoaAccess = api;
    root.__alekTableAccess = api;
})(window);
