(function (root) {
    "use strict";
    // A player who has no character in the open adventure is invited once (per adventure and
    // page load) to create one. The character opens on its sheet and belongs to that player.
    const A = root.JoaAccess,
        L = root.JoaLive,
        config = root.__JOA_WEB__;
    const offered = new Set();
    let dialog = null;

    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };

    function close() {
        dialog?.remove();
        dialog = null;
    }

    function offer() {
        dialog = el("div", "joa-first-character");
        dialog.setAttribute("role", "dialog");
        dialog.setAttribute("aria-modal", "true");
        const card = el("section", "joa-first-character-card");
        const create = el("button", "joa-table-primary", "Karakterimi kur");
        const later = el("button", "", "Sonra");
        create.type = later.type = "button";
        create.addEventListener("click", async () => {
            create.disabled = later.disabled = true;
            close();
            const made = await root.__alekCreateOwnCharacter?.();
            if (!made) return root.Notice?.("Karakter kurulamadı. Mevcudat'tayken K ile yeniden deneyebilirsin.", 6000);
            // The sheet is the character creation screen: open it the way the Mevcudat does.
            root.__ALEK_LEGACY_BRIDGE__?.openJoAEntitySheet?.(`character:${made.id}`, { origin: "inventory" });
        });
        later.addEventListener("click", close);
        const actions = el("div", "joa-first-character-actions");
        actions.append(create, later);
        card.append(
            el("h2", "", `Hoş geldin, ${config.player.name}`),
            el("p", "", "Bu macerada henüz bir karakterin yok. Şimdi kur: kağıdı açılınca adını, ırkını ve değerlerini sen belirlersin."),
            el("p", "", "Karakterin ve taşıdıkları yalnız sana aittir; Anlatıcı onları değiştiremez, yalnız sana eşya verebilir."),
            el("small", "", "İstersen sonra Mevcudat'tayken K tuşuyla da kurabilirsin."),
            actions,
        );
        dialog.append(card);
        for (const type of ["keydown", "keyup", "keypress"]) dialog.addEventListener(type, (event) => event.stopPropagation());
        document.body.appendChild(dialog);
        create.focus();
    }

    function check() {
        if (dialog || A.isMaster() || !A.ready() || A.ownsAny()) return;
        const folder = A.folder();
        const port = root.__alekLiveSyncPort;
        if (!folder || offered.has(folder) || !port?.ready?.() || port.busy?.() || L.ceremony()) return;
        if (root.__alekCurrentPrimarySurface !== "inventory") return;
        offered.add(folder);
        offer();
    }

    root.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !dialog || L.ceremony() || document.querySelector(".alek-emoji-keyboard")) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
    }, true);
    A.onChange(() => {
        if (dialog && A.ownsAny()) close();
    });
    setInterval(check, 1000);
    root.JoaFirstCharacter = Object.freeze({ check, close });
})(window);
