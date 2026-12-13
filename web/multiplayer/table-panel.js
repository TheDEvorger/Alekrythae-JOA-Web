(function (root) {
    "use strict";
    // Floating table panel: who is here, where they are, sync state, invite link and chat.
    const L = root.JoaLive;
    const config = root.__JOA_WEB__;
    const STATUS = {
        connecting: "Bağlanıyor…",
        online: "Masaya bağlı",
        reconnecting: "Bağlantı koptu, yeniden deneniyor…",
        offline: "Bağlantı yok",
    };
    const SYNC = { synced: "Herkesle eşit", waiting: "Açık pencere kapanınca güncellenecek", applying: "Değişiklikler alınıyor…" };
    let panel = null,
        unread = 0,
        info = null;

    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };

    const REACH = {
        internet: "Bağlantı internetten açılır.",
        lan: "Tünel kapalı: bağlantıyı yalnız aynı ağdakiler açabilir.",
        here: "Bu bağlantı yalnız bu bilgisayarda çalışır.",
    };

    async function copyInvite(button) {
        // The tunnel address can change while the table runs; always ask the server first.
        const fresh = await L.tableInfo();
        if (fresh?.ok) info = fresh;
        if (!info?.table?.invite) return;
        const link = root.JoaInvite.link(info, config.tableId, info.table.invite);
        panel.querySelector(".joa-table-reach").textContent = REACH[root.JoaInvite.reach(info)];
        try {
            await root.navigator.clipboard.writeText(link);
            button.textContent = "Kopyalandı ✓";
        } catch (_) {
            root.prompt("Davet bağlantısı:", link);
        }
        setTimeout(() => (button.textContent = "Davet bağlantısını kopyala"), 2200);
    }

    function renderPlayers() {
        const list = panel.querySelector(".joa-table-players");
        const byPlayer = new Map();
        for (const client of L.presence()) {
            const entry = byPlayer.get(client.playerId) || { ...client, places: new Set() };
            const place = [client.adventure, client.surface].filter(Boolean).join(" · ");
            if (place) entry.places.add(place);
            byPlayer.set(client.playerId, entry);
        }
        list.replaceChildren(
            ...[...byPlayer.values()].map((player) => {
                const item = el("li", "joa-table-player");
                const dot = el("span", "joa-table-dot");
                dot.style.background = player.color;
                const name = el("strong", "", player.name + (player.playerId === config.player.id ? " (sen)" : ""));
                const role = player.role === "master" ? el("em", "joa-table-role", "Anlatıcı") : null;
                const where = el("small", "", [...player.places].join(" / ") || "Masada");
                item.append(dot, name, ...(role ? [role] : []), where);
                return item;
            }),
        );
        panel.querySelector(".joa-table-count").textContent = String(byPlayer.size);
    }

    function renderStatus() {
        const status = L.status();
        const sync = root.JoaRemoteApply?.state() || "synced";
        panel.dataset.status = status;
        panel.dataset.sync = sync;
        panel.querySelector(".joa-table-status").textContent = status === "online" ? SYNC[sync] || STATUS.online : STATUS[status] || status;
    }

    function setOpen(open) {
        panel.dataset.open = open ? "true" : "false";
        if (open) {
            unread = 0;
            panel.querySelector(".joa-table-unread").textContent = "";
        }
    }

    function bumpUnread() {
        if (panel.dataset.open === "true") return;
        unread++;
        panel.querySelector(".joa-table-unread").textContent = unread > 9 ? "9+" : String(unread);
    }

    function build() {
        panel = el("aside", "joa-table-panel");
        panel.dataset.open = "false";
        const pill = el("button", "joa-table-pill");
        pill.type = "button";
        pill.title = "Masa: oyuncular ve sohbet";
        pill.append(el("span", "joa-table-signal"), el("span", "joa-table-name", config.tableName), el("span", "joa-table-count", "1"), el("span", "joa-table-unread"));
        pill.addEventListener("click", () => setOpen(panel.dataset.open !== "true"));
        const sheet = el("section", "joa-table-sheet");
        const header = el("header", "joa-table-header");
        const close = el("button", "joa-table-close", "×");
        close.type = "button";
        close.title = "Kapat";
        close.addEventListener("click", () => setOpen(false));
        header.append(el("strong", "", config.tableName), close);
        const invite = el("div", "joa-table-invite");
        const tools = el("footer", "joa-table-tools");
        const rename = el("button", "", "Adımı değiştir");
        rename.type = "button";
        rename.addEventListener("click", async () => {
            const next = root.prompt("Masada görünecek adın (girişte de bu adı kullanırsın):", config.player.name);
            if (!next) return;
            const result = await L.rename(next);
            if (result.ok) config.player.name = result.me.name;
            else root.Notice?.(result.error === "name_taken" ? "Bu ad masada kullanılıyor." : "Ad değiştirilemedi.", 4000);
        });
        const leave = el("button", "", "Masadan ayrıl");
        leave.type = "button";
        leave.addEventListener("click", () => root.location.assign(`/?ayrildi=${encodeURIComponent(config.tableId)}`));
        tools.append(rename, leave);
        const chat = el("div", "joa-table-chat");
        const roster = el("div", "joa-table-roster");
        sheet.append(header, el("p", "joa-table-status"), invite, el("ul", "joa-table-players"), roster, chat, tools);
        panel.append(pill, sheet);
        // Typing here must never reach the application's global shortcuts.
        for (const type of ["keydown", "keyup", "keypress"]) panel.addEventListener(type, (event) => event.stopPropagation());
        document.body.appendChild(panel);
        root.JoaTableChat?.mount(chat, { onMessage: bumpUnread });
        root.JoaTableRoster?.mount(roster);
    }

    // Esc closes the panel like any other temporary window. Something of the application lying
    // over it (the palette, the guide, the farewell) or in use instead of it closes first.
    const ABOVE = ".alek-emoji-keyboard, .shortcut-atlas-shade, .alek-cosmic-farewell, .joa-first-character";
    function closeOnEscape(event) {
        if (event.key !== "Escape" || panel.hidden || panel.dataset.open !== "true" || document.querySelector(ABOVE)) return;
        const focused = panel.contains(document.activeElement);
        if (!focused && root.__alekHasHardBlockingWindow?.()) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (focused) document.activeElement.blur();
        setOpen(false);
    }

    async function loadInfo() {
        const result = await L.tableInfo();
        if (!result?.ok) return;
        info = result;
        const invite = panel.querySelector(".joa-table-invite");
        invite.replaceChildren();
        if (config.player.role !== "master") return;
        const copy = el("button", "joa-table-primary", "Davet bağlantısını kopyala");
        copy.type = "button";
        copy.addEventListener("click", () => copyInvite(copy));
        const rotate = el("button", "", "Yeni davet");
        rotate.type = "button";
        rotate.title = "Eski bağlantı geçersiz olur; masadakiler etkilenmez.";
        rotate.addEventListener("click", async () => {
            if (!root.confirm("Eski davet bağlantısı geçersiz olsun mu? Masadaki oyuncular etkilenmez.")) return;
            const rotated = await L.rotateInvite();
            if (rotated.ok) info.table.invite = rotated.invite;
        });
        invite.append(copy, rotate, el("small", "joa-table-reach", REACH[root.JoaInvite.reach(info)]));
    }

    function mount() {
        if (panel) return;
        build();
        root.addEventListener("keydown", closeOnEscape, true);
        L.on("presence", renderPlayers);
        L.on("status", renderStatus);
        L.on("status", (status) => status === "online" && void loadInfo());
        root.JoaRemoteApply?.onState(renderStatus);
        renderStatus();
        renderPlayers();
        void loadInfo();
        // The Blue Moon opening and farewell are full-screen ceremonies: stay out of them.
        setInterval(() => (panel.hidden = L.ceremony()), 800);
    }

    root.JoaTablePanel = Object.freeze({ mount, open: () => setOpen(true) });
})(window);
