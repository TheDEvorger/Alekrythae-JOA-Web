(function (root) {
    "use strict";
    // The table's live channel plus presence reporting (which adventure and surface this
    // tab shows). WebSocket first: Cloudflare quick tunnels carry WebSockets but not
    // server-sent events. If a WebSocket never comes up (a proxy without upgrade support),
    // the channel falls back to server-sent events. Every "hello" after a drop triggers a
    // resync because events may have been missed meanwhile.
    const T = root.JoaTransport;
    const listeners = new Map();
    let status = "connecting",
        greeted = false,
        reported = "",
        presence = [],
        socket = null,
        events = null,
        failures = 0,
        socketWorked = false,
        stopped = false;

    function on(name, handler) {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name).add(handler);
        return () => listeners.get(name)?.delete(handler);
    }

    function emit(name, data) {
        for (const handler of listeners.get(name) || []) {
            try {
                handler(data);
            } catch (error) {
                console.error(`[joa] canlı olay işleyicisi (${name})`, error);
            }
        }
    }

    function setStatus(next) {
        if (status === next) return;
        status = next;
        emit("status", status);
    }

    const SURFACES = { inventory: "Mevcudat", tavern: "Tavern", help: "Kısayollar" };
    // The Blue Moon opening (until an adventure is entered) and the F1 farewell.
    const ceremony = () => root.__ALEK_COSMIC_OPENING_LOCKED__ === true || !!document.querySelector(".alek-cosmic-farewell");
    function currentPresence() {
        const info = root.__alekLiveSyncPort?.info?.() || { folder: "", name: "" };
        const sheet = !!document.querySelector(".character-detail-open, #alekLegacyMainPanel.character-detail-open");
        const surface = ceremony() ? "Mavi Ay" : sheet ? "Kağıt" : SURFACES[root.__alekCurrentPrimarySurface] || "";
        return { folder: info.folder, adventure: info.name, surface };
    }

    function reportPresence(force = false) {
        if (status !== "online") return;
        const next = currentPresence();
        const text = JSON.stringify(next);
        if (!force && text === reported) return;
        reported = text;
        void T.rpc("mp.presence", next);
    }

    function receive(event, data) {
        if (event === "hello") {
            presence = data.presence || [];
            setStatus("online");
            emit("presence", presence);
            if (greeted) emit("resync", data);
            greeted = true;
            reportPresence(true);
            return;
        }
        if (event === "presence") presence = data;
        emit(event, data);
    }

    function socketUrl() {
        const url = new URL(T.url(`live?client=${encodeURIComponent(T.clientId)}`), root.location.href);
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        return url.href;
    }

    function openSocket() {
        if (stopped) return;
        let helloHere = false;
        const ws = new WebSocket(socketUrl());
        socket = ws;
        ws.onmessage = (message) => {
            let packet;
            try {
                packet = JSON.parse(message.data);
            } catch (_) {
                return;
            }
            if (packet?.event === "hello") helloHere = socketWorked = true;
            if (packet?.event) receive(packet.event, packet.data);
        };
        ws.onclose = () => {
            if (socket !== ws || stopped) return;
            setStatus("reconnecting");
            failures = helloHere ? 0 : failures + 1;
            if (!socketWorked && failures >= 3) return openEvents();
            // A refused upgrade looks like a network error; an RPC reveals a lost session (401).
            if (failures >= 2) void T.rpc("mp.table.info", {});
            setTimeout(openSocket, Math.min(10000, 800 * 2 ** Math.min(failures, 4)));
        };
    }

    function openEvents() {
        if (stopped || events) return;
        socket = null;
        events = new EventSource(T.url(`events?client=${encodeURIComponent(T.clientId)}`));
        for (const name of ["hello", "docs", "registry", "adventures", "presence", "chat", "owners"])
            events.addEventListener(name, (event) => {
                try {
                    receive(name, JSON.parse(event.data));
                } catch (_) {
                    /* malformed event */
                }
            });
        events.onerror = () => setStatus(events.readyState === EventSource.CLOSED ? "offline" : "reconnecting");
    }

    function start() {
        if (socket || events || stopped) return;
        if (typeof root.WebSocket === "function") openSocket();
        else openEvents();
        setInterval(() => reportPresence(false), 1500);
        // Surface changes are reported at once; the interval catches everything else.
        for (const name of ["alek:view-changed", "alek:opening-unlocked", "alek:adventure-session-changed"])
            root.addEventListener(name, () => setTimeout(() => reportPresence(false), 50));
        root.addEventListener("joa:session-lost", () => {
            stopped = true;
            setStatus("offline");
            socket?.close();
            events?.close();
        });
    }

    root.JoaLive = Object.freeze({
        start,
        on,
        ceremony,
        status: () => status,
        transport: () => (events ? "events" : socket ? "websocket" : "none"),
        presence: () => presence,
        sendChat: (text) => T.rpc("mp.chat.send", { text }),
        history: () => T.rpc("mp.chat.history", {}),
        tableInfo: () => T.rpc("mp.table.info", {}),
        rotateInvite: () => T.rpc("mp.table.rotateInvite", {}),
        rename: (name) => T.rpc("mp.player.rename", { name }),
    });
})(window);
