(function () {
    "use strict";
    // Lobby: create a table, join one from an invite link, or return to known tables.
    const $ = (selector) => document.querySelector(selector);
    const params = new URLSearchParams(location.search);
    const KNOWN_KEY = "joa.knownTables";
    const ERRORS = {
        admin_key_required: "Bu sunucuda uzaktan masa kurmak için sunucu anahtarı gerekiyor.",
        invalid_invite: "Davet bağlantısı geçersiz ya da yenilenmiş. Anlatıcıdan yeni bağlantı iste.",
        invalid_password: "Masa parolası yanlış.",
        invalid_login: "Ad ya da parola yanlış. Parolanı unuttuysan Anlatıcı sıfırlayabilir.",
        weak_password: "Parola en az 4 karakter olmalı.",
        invalid_name: "Bir ad yazmalısın.",
        too_many_attempts: "Çok fazla deneme yapıldı. Birkaç dakika sonra yeniden dene.",
        table_full: "Bu masa dolu. Anlatıcıyla konuş.",
        table_not_found: "Masa bulunamadı ya da davet bağlantısı geçersiz.",
        network_error: "Sunucuya ulaşılamadı.",
    };

    const REACH = {
        internet: "Bu bağlantı internetten açılır (Cloudflare tüneli).",
        lan: "Tünel kapalı: bu bağlantıyı yalnız aynı ağdaki (aynı Wi-Fi) kişiler açabilir. İnternetten oynamak için masayı “Masayı Aç” ile başlat.",
        here: "Bu bağlantı yalnız bu bilgisayarda çalışır.",
    };

    const known = () => {
        try {
            return JSON.parse(localStorage.getItem(KNOWN_KEY) || "[]").filter((t) => /^[a-z0-9]{10}$/.test(t.id));
        } catch (_) {
            return [];
        }
    };
    function remember(id, name) {
        const list = known().filter((table) => table.id !== id);
        list.unshift({ id, name: String(name || id), at: Date.now() });
        localStorage.setItem(KNOWN_KEY, JSON.stringify(list.slice(0, 12)));
    }

    async function call(path, body) {
        try {
            const response = await fetch(path, {
                method: body ? "POST" : "GET",
                credentials: "same-origin",
                headers: body ? { "Content-Type": "application/json", "X-JOA": "1" } : {},
                body: body ? JSON.stringify(body) : undefined,
            });
            return (await response.json().catch(() => null)) || { ok: false, error: `http_${response.status}` };
        } catch (_) {
            return { ok: false, error: "network_error" };
        }
    }

    const error = (code) => ($("[data-error]").textContent = code ? ERRORS[code] || `İşlem başarısız (${code}).` : "");
    const show = (view) => (document.querySelector(`[data-view="${view}"]`).hidden = false);
    const tableUrl = (id) => `/t/${encodeURIComponent(id)}/`;

    function message(title, text, link, label) {
        $("[data-message-title]").textContent = title;
        $("[data-message-text]").textContent = text;
        const anchor = $("[data-message-link]");
        anchor.hidden = !link;
        if (link) {
            anchor.href = link;
            anchor.textContent = label;
        }
        show("message");
    }

    function renderKnown(except) {
        const list = known().filter((table) => table.id !== except);
        if (!list.length) return;
        $("[data-known-list]").replaceChildren(
            ...list.map((table) => {
                const item = document.createElement("li");
                const link = document.createElement("a");
                link.href = tableUrl(table.id);
                link.textContent = table.name;
                item.appendChild(link);
                return item;
            }),
        );
        $("[data-known]").hidden = false;
    }

    // One form signs in and signs up: a known name needs its password, a new name opens an account.
    async function joinView(id, invite, info) {
        info = info || (await call(`/api/tables/${encodeURIComponent(id)}?davet=${encodeURIComponent(invite)}`));
        if (!info.ok) return message("Masaya ulaşılamadı", ERRORS[info.error] || ERRORS.table_not_found);
        $("[data-join-title]").textContent = invite
            ? `“${info.table.name}” masasına çağrıldın. ${info.table.players} kişi kayıtlı.`
            : `“${info.table.name}” · bu bilgisayar masanın sahibi. Adın ve parolanla gir.`;
        $("[data-password-row]").hidden = !info.table.needsPassword || !invite;
        if (info.me) {
            $("[data-returning]").hidden = false;
            $("[data-returning-name]").textContent = info.me.name;
            $("[data-returning-link]").href = tableUrl(id);
            remember(id, info.table.name);
        }
        show("join");
        $("[data-join-form]").addEventListener("submit", async (event) => {
            event.preventDefault();
            error("");
            const form = new FormData(event.target);
            const joined = await call(`/api/tables/${encodeURIComponent(id)}/join`, {
                invite: invite || "", name: form.get("name"), password: form.get("password") || "", tablePassword: form.get("tablePassword") || "",
            });
            if (!joined.ok) return error(joined.error);
            remember(id, info.table.name);
            location.assign(tableUrl(id));
        });
    }

    async function returnView(id, left) {
        const info = await call(`/api/tables/${encodeURIComponent(id)}`);
        if (info.ok && info.me) {
            remember(id, info.table.name);
            return message(left ? "Masadan ayrıldın" : info.table.name, left ? "Mavi Ay kapandı. İstediğinde geri dönebilirsin." : `${info.me.name} olarak girişlisin.`, tableUrl(id), "Masaya dön");
        }
        // Only the host machine sees a table without its invite: let its owner sign in.
        if (info.ok) return joinView(id, "", info);
        message("Davet gerekli", "Bu masaya girmek için Anlatıcının paylaştığı davet bağlantısını aç; sonra adın ve parolanla giriş yap.");
    }

    async function createView() {
        const server = await call("/api/server");
        $("[data-admin-row]").hidden = !!server.canCreate;
        show("create");
        $("[data-create-form]").addEventListener("submit", async (event) => {
            event.preventDefault();
            error("");
            const form = new FormData(event.target);
            const created = await call("/api/tables", Object.fromEntries(form));
            if (!created.ok) return error(created.error);
            const { id, name, invite } = created.table;
            remember(id, name);
            // Fill the invite and the enter link first: the panel never shows them empty.
            const addresses = await call("/api/server");
            $("[data-invite]").value = window.JoaInvite.link(addresses, id, invite);
            $("[data-reach]").textContent = REACH[window.JoaInvite.reach(addresses)];
            $("[data-enter]").href = tableUrl(id);
            $("[data-create-form]").hidden = true;
            $("[data-created]").hidden = false;
        });
        $("[data-copy]").addEventListener("click", async () => {
            const input = $("[data-invite]");
            try {
                await navigator.clipboard.writeText(input.value);
                $("[data-copy]").textContent = "Kopyalandı ✓";
            } catch (_) {
                input.select();
            }
        });
    }

    const id = params.get("masa") || params.get("ayrildi") || "";
    const invite = params.get("davet");
    if (id && invite) {
        // Keep the invite secret out of history entries and screenshots of the address bar.
        history.replaceState(null, "", `/?masa=${encodeURIComponent(id)}`);
        void joinView(id, invite);
    } else if (id) void returnView(id, params.has("ayrildi"));
    else void createView();
    renderKnown(id);
})();
