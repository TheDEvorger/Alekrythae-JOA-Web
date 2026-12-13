(function (root) {
    "use strict";
    // "Oyuncular ve karakterler" in the table panel. Everyone sees whose character is whose in
    // the open adventure. The master also sees every account, resets forgotten passwords and
    // gives unowned characters to players (or takes one as their own: master + player).
    const T = root.JoaTransport,
        L = root.JoaLive,
        A = root.JoaAccess;
    let box = null,
        players = [],
        busy = false;

    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };
    const button = (text, onClick, title = "") => {
        const node = el("button", "", text);
        node.type = "button";
        node.title = title;
        node.addEventListener("click", onClick);
        return node;
    };

    function characters() {
        const list = root.__alekLiveSyncPort?.records?.()?.characters?.characters;
        return (Array.isArray(list) ? list : []).map((record) => ({
            id: String(record.id),
            // Same full-name form as the application's cards ("Ad ⟡ Soyad").
            name: [record.name, record.surname].map((part) => String(part || "").trim()).filter(Boolean).join(" ⟡ ") || "Adsız karakter",
        }));
    }

    async function assign(characterId, playerId) {
        if (busy) return;
        busy = true;
        const result = await T.rpc("mp.characters.assign", { folder: A.folder(), characterId, playerId });
        busy = false;
        if (!result?.ok)
            root.Notice?.(result?.error === "owned_by_player" ? "Bu karakter bir oyuncuya ait; Anlatıcı onu başkasına veremez." : "Karakter atanamadı.", 5000);
        void A.reload();
    }

    async function reset(player) {
        if (!root.confirm(`${player.name} adlı oyuncunun parolası sıfırlansın mı? Açık oturumu kapanır; aynı adla girip yeni parola belirler.`)) return;
        const result = await T.rpc("mp.player.resetPassword", { playerId: player.playerId });
        root.Notice?.(result?.ok ? `${player.name}: parola sıfırlandı. Aynı adla girip yeni parolasını belirleyebilir.` : "Parola sıfırlanamadı.", 6000);
        void load();
    }

    function giveSelect(player, free) {
        const select = el("select", "joa-roster-give");
        select.append(new Option(player.role === "master" ? "Kendime karakter al…" : "Karakter ver…", ""));
        for (const character of free) select.append(new Option(character.name, character.id));
        select.disabled = !free.length;
        select.title = free.length ? "Sahipsiz bir karakteri bu kişiye ver" : "Bu macerada sahipsiz karakter yok";
        select.addEventListener("change", () => select.value && void assign(select.value, player.playerId));
        return select;
    }

    function render() {
        if (!box) return;
        const owners = A.owners();
        const all = characters();
        // Unowned and not carried inside a player's character (the master can still edit it).
        const free = all.filter((character) => !owners[character.id] && A.canEdit(`character:${character.id}`));
        const online = new Set(L.presence().map((client) => client.playerId));
        const mine = (playerId) => all.filter((character) => owners[character.id] === playerId);
        const rows = (A.isMaster() ? players : players.filter((player) => player.playerId === A.me)).map((player) => {
            const row = el("li", "joa-roster-row");
            const dot = el("span", "joa-table-dot");
            dot.style.background = online.has(player.playerId) ? player.color : "transparent";
            dot.style.borderColor = player.color;
            const head = el("div", "joa-roster-head");
            head.append(dot, el("strong", "", player.name + (player.playerId === A.me ? " (sen)" : "")));
            if (player.role === "master") head.append(el("em", "joa-table-role", "Anlatıcı"));
            if (player.needsPassword && player.role !== "master") head.append(el("em", "joa-roster-warn", "parola bekliyor"));
            const owned = mine(player.playerId).map((character) => character.name);
            const text = A.folder() ? (owned.length ? `Karakteri: ${owned.join(", ")}` : player.role === "master" ? "Yalnız Anlatıcı" : "Henüz karakteri yok") : "Macera açık değil";
            row.append(head, el("small", "", text));
            if (A.isMaster() && A.folder()) {
                const tools = el("div", "joa-roster-tools");
                tools.append(giveSelect(player, free));
                if (player.role !== "master") tools.append(button("Parolayı sıfırla", () => void reset(player), "Unutulan parolayı temizler"));
                row.append(tools);
            }
            return row;
        });
        const list = el("ul", "joa-roster-list");
        list.append(...rows);
        box.replaceChildren(el("h3", "", A.isMaster() ? "Oyuncular ve karakterler" : "Karakterin"), list);
    }

    async function load() {
        const result = await T.rpc("mp.players.roster", {});
        if (result?.ok) players = result.players;
        render();
    }

    function mount(container) {
        box = container;
        A.onChange(render);
        L.on("presence", () => (players.length && !L.presence().every((c) => players.some((p) => p.playerId === c.playerId)) ? void load() : render()));
        L.on("status", (status) => status === "online" && void load());
        void load();
    }

    root.JoaTableRoster = Object.freeze({ mount, refresh: load });
})(window);
