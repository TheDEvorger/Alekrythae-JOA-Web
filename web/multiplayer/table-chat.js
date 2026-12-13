(function (root) {
    "use strict";
    // Out-of-character table chat. Dice are rolled by the server so nobody can fake them.
    const L = root.JoaLive;
    const time = (iso) => {
        const date = new Date(iso);
        return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
    };
    const ERRORS = {
        rate_limited: "Biraz yavaş: çok hızlı mesaj gönderiyorsun.",
        invalid_dice: "Zar biçimi: /zar 2d6+1 (en çok 50 zar, 2–1000 yüz).",
        empty_message: "",
    };

    function line(message) {
        const item = document.createElement("li");
        item.className = `joa-chat-line joa-chat-${message.kind === "dice" ? "dice" : "text"}`;
        const who = document.createElement("strong");
        who.textContent = message.name;
        who.style.color = message.color || "";
        const body = document.createElement("span");
        if (message.kind === "dice" && message.dice) {
            const { label, rolls, bonus, total } = message.dice;
            const extra = bonus ? ` ${bonus > 0 ? "+" : "−"} ${Math.abs(bonus)}` : "";
            body.textContent = `🎲 ${label}: [${rolls.join(", ")}]${extra} = ${total}`;
        } else body.textContent = message.text;
        const at = document.createElement("time");
        at.textContent = time(message.at);
        item.append(at, who, body);
        return item;
    }

    function mount(container, { onMessage = () => {} } = {}) {
        const log = document.createElement("ol");
        log.className = "joa-chat-log";
        log.setAttribute("aria-live", "polite");
        const form = document.createElement("form");
        form.className = "joa-chat-form";
        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = 500;
        input.placeholder = "Masaya yaz… (zar: /zar 2d6+1)";
        input.autocomplete = "off";
        const send = document.createElement("button");
        send.type = "submit";
        send.textContent = "Gönder";
        const hint = document.createElement("small");
        hint.className = "joa-chat-hint";
        form.append(input, send);
        container.append(log, form, hint);
        const seen = new Set();
        const add = (message, notify) => {
            if (!message?.id || seen.has(message.id)) return;
            seen.add(message.id);
            const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
            log.appendChild(line(message));
            while (log.children.length > 200) log.firstElementChild.remove();
            if (nearBottom || !notify) log.scrollTop = log.scrollHeight;
            if (notify) onMessage(message);
        };
        form.addEventListener("submit", async (event) => {
            event.preventDefault();
            const text = input.value.trim();
            if (!text) return;
            send.disabled = true;
            const result = await L.sendChat(text);
            send.disabled = false;
            if (result?.ok) {
                input.value = "";
                hint.textContent = "";
                add(result.message, false);
            } else hint.textContent = ERRORS[result?.error] ?? "Mesaj gönderilemedi.";
            input.focus();
        });
        L.on("chat", (message) => add(message, true));
        L.on("status", async (status) => {
            if (status !== "online") return;
            const history = await L.history();
            for (const message of history?.messages || []) add(message, false);
        });
    }

    root.JoaTableChat = Object.freeze({ mount });
})(window);
