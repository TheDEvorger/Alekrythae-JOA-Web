"use strict";
// Live channel per table: document/registry changes, presence and table chat. A browser
// tab connects over WebSocket (works through Cloudflare quick tunnels) or, as a fallback,
// server-sent events. One tab = one client id; a player is online while any tab is.
const websocket = require("./websocket");

const LEAVE_GRACE_MS = 4000;
// Open tabs per player: a new one beyond this closes that player's oldest channel.
const TABS_PER_PLAYER = 8;

class Hub {
    constructor() {
        this.tables = new Map();
        this.timers = new Map();
    }

    clients(tableId) {
        if (!this.tables.has(tableId)) this.tables.set(tableId, new Map());
        return this.tables.get(tableId);
    }

    // A sink is { send(event, data), end() }; `closed` must be called once when it ends.
    register(tableId, player, clientId, makeSink) {
        const clients = this.clients(tableId);
        clients.get(clientId)?.sink.end();
        const mine = [...clients.values()].filter((other) => other.player.id === player.id && other.id !== clientId && !other.gone);
        for (const old of mine.slice(0, Math.max(0, mine.length - TABS_PER_PLAYER + 1))) old.sink.end();
        const client = { id: clientId, player, presence: { folder: "", adventure: "", surface: "" }, gone: 0, sink: null };
        const closed = () => {
            if (clients.get(clientId) !== client || client.gone) return;
            client.gone = Date.now();
            setTimeout(() => {
                if (clients.get(clientId) === client) clients.delete(clientId);
                this.announce(tableId);
            }, LEAVE_GRACE_MS);
        };
        client.sink = makeSink(closed);
        if (!client.sink) return;
        clients.set(clientId, client);
        this.send(client, "hello", { clientId, player: publicPlayer(player), presence: this.presence(tableId) });
        this.announce(tableId);
    }

    connectEvents(tableId, player, clientId, req, res) {
        this.register(tableId, player, clientId, (closed) => {
            res.writeHead(200, {
                "Content-Type": "text/event-stream; charset=utf-8",
                "Cache-Control": "no-cache, no-transform",
                Connection: "keep-alive",
                "X-Accel-Buffering": "no",
            });
            res.write("retry: 2000\n\n");
            const heartbeat = setInterval(() => res.write(": ping\n\n"), 20000);
            req.on("close", () => {
                clearInterval(heartbeat);
                closed();
            });
            return { send: (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`), end: () => res.end() };
        });
    }

    connectSocket(tableId, player, clientId, req, socket) {
        this.register(tableId, player, clientId, (closed) => {
            const sink = websocket.accept(req, socket, { onClose: closed });
            return sink && { send: (event, data) => sink.send(JSON.stringify({ event, data })), end: () => sink.end() };
        });
    }

    send(client, event, data) {
        if (client.gone) return;
        try {
            client.sink.send(event, data);
        } catch (_) {
            client.gone = Date.now();
        }
    }

    broadcast(tableId, event, data) {
        for (const client of this.tables.get(tableId)?.values() || []) this.send(client, event, data);
    }

    // A tab id belongs to the player who opened it; others may not reuse it.
    mayUse(tableId, clientId, playerId) {
        const client = this.tables.get(tableId)?.get(String(clientId || ""));
        return !client || client.player.id === playerId;
    }

    owns(tableId, clientId, playerId) {
        const client = this.tables.get(tableId)?.get(String(clientId || ""));
        return !!client && client.player.id === playerId;
    }

    setPresence(tableId, clientId, patch) {
        const client = this.tables.get(tableId)?.get(clientId);
        if (!client) return false;
        const clip = (value) => String(value ?? "").slice(0, 120);
        client.presence = { folder: clip(patch.folder), adventure: clip(patch.adventure), surface: clip(patch.surface).slice(0, 24) };
        this.announce(tableId);
        return true;
    }

    // A reset password ends the player's sessions; their open tabs lose the live channel too.
    disconnectPlayer(tableId, playerId) {
        for (const client of this.tables.get(tableId)?.values() || []) if (client.player.id === playerId) client.sink.end();
    }

    rename(tableId, player) {
        for (const client of this.tables.get(tableId)?.values() || []) if (client.player.id === player.id) client.player = player;
        this.announce(tableId);
    }

    presence(tableId) {
        return [...(this.tables.get(tableId)?.values() || [])]
            .filter((client) => !client.gone)
            .map((client) => ({ clientId: client.id, ...publicPlayer(client.player), ...client.presence }));
    }

    announce(tableId) {
        clearTimeout(this.timers.get(tableId));
        this.timers.set(tableId, setTimeout(() => this.broadcast(tableId, "presence", this.presence(tableId)), 150));
    }

    close() {
        for (const timer of this.timers.values()) clearTimeout(timer);
        for (const clients of this.tables.values()) for (const client of clients.values()) client.sink.end();
        this.tables.clear();
    }
}

const publicPlayer = (player) => ({ playerId: player.id, name: player.name, role: player.role, color: player.color });

module.exports = { Hub, publicPlayer };
