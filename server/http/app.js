"use strict";
// HTTP routes. Public: lobby, table creation/joining. Everything under /t/<id>/ requires
// the table's session cookie; state-changing requests also require the X-JOA header.
const http = require("node:http");
const path = require("node:path");
const crypto = require("node:crypto");
const { Tables } = require("../tables/tables");
const { Hub, publicPlayer } = require("../sync/hub");
const { Chat } = require("../sync/chat");
const { loadChronicle } = require("../sync/chronicle");
const { createBundler, sendBundle } = require("./bundle");
const { hostPage, tablePolicy, LOBBY_POLICY } = require("./host-page");
const { serveFile, memberFileHeaders } = require("./static");
const { PlayerQuota } = require("../storage/player-files");
const { send, json, redirect, readJson, cookies, sessionCookie, isLocal, trustedWrite } = require("./respond");
const { splitRelative } = require("../storage/paths");
const transfers = require("./transfer-routes");
const files = require("../storage/files");
const { dispatch } = require("../rpc/dispatch");
const websocket = require("../sync/websocket");
const { lanUrls, normalizePublicUrl } = require("./addresses");

const CLIENT_ID = /^[A-Za-z0-9-]{8,64}$/;
const JOIN_STATUS = { invalid_password: 403, invalid_login: 403, too_many_attempts: 429, weak_password: 400, invalid_name: 400, table_full: 403 };
const segments = (pathname) => {
    try {
        return pathname.split("/").filter(Boolean).map(decodeURIComponent);
    } catch (_) {
        return null;
    }
};
const sameKey = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

function createServer(config) {
    const tables = new Tables(config.dataRoot);
    const services = { config, tables, hub: new Hub(), chat: new Chat(), chronicle: loadChronicle(config.productRoot), quota: new PlayerQuota() };
    let publicUrl = normalizePublicUrl(config.publicUrl);
    // Where invite links should point: the tunnel/public address, else this machine's LAN address.
    services.addresses = () => ({ publicUrl, lanUrls: lanUrls(server.address()?.port) });
    const bundle = createBundler(config.productRoot);
    const webRoot = path.join(config.productRoot, "web");

    const rootsFor = (table, player) => ({ ...tables.roots(table, player.id), productRoot: config.productRoot });
    const context = (table, player, clientId) => ({ ...services, table, player, clientId, roots: rootsFor(table, player) });

    async function api(req, res, parts, url) {
        if (parts[1] === "health") return json(res, 200, { ok: true });
        if (parts[1] === "server")
            return json(res, 200, { ok: true, canCreate: isLocal(req) || config.openTables, version: config.version, ...services.addresses() });
        if (parts[1] !== "tables") return json(res, 404, { ok: false, error: "not_found" });
        if (req.method === "POST" && !trustedWrite(req)) return json(res, 403, { ok: false, error: "missing_header" });
        if (parts.length === 2 && req.method === "POST") {
            const body = await readJson(req, 64 * 1024);
            const key = String(body.adminKey || "");
            if (!isLocal(req) && !config.openTables && !(key && sameKey(key, config.adminKey)))
                return json(res, 403, { ok: false, error: "admin_key_required" });
            const created = tables.create({ name: body.name, masterName: body.masterName, password: body.password, masterPassword: body.masterPassword });
            if (created.error) return json(res, 400, { ok: false, error: created.error });
            return json(res, 200, { ok: true, table: { id: created.table.id, name: created.table.name, invite: created.table.invite }, player: publicPlayer(created.player) },
                { "Set-Cookie": sessionCookie(req, created.table.id, created.token) });
        }
        const table = tables.load(parts[2]);
        const session = table ? tables.authenticate(table.id, cookies(req)[`joa_${table.id}`]) : null;
        if (parts.length === 3 && req.method === "GET") {
            // The host machine may sign in to its own tables without the invite.
            const invited = tables.validInvite(table, url.searchParams.get("davet"));
            if (!table || (!session && !invited && !isLocal(req))) return json(res, 404, { ok: false, error: "table_not_found" });
            return json(res, 200, { ok: true, table: tables.publicInfo(table), me: session ? publicPlayer(session.player) : null, invited });
        }
        if (parts[3] === "join" && req.method === "POST") {
            const body = await readJson(req, 64 * 1024);
            const joined = table ? tables.join(table.id, body, { local: isLocal(req) }) : { error: "table_not_found" };
            if (joined.error) return json(res, JOIN_STATUS[joined.error] || 404, { ok: false, error: joined.error });
            return json(res, 200, { ok: true, player: publicPlayer(joined.player), created: joined.created },
                { "Set-Cookie": sessionCookie(req, table.id, joined.token) });
        }
        return json(res, 404, { ok: false, error: "not_found" });
    }

    async function tableRoute(req, res, parts, url) {
        const table = tables.load(parts[1]);
        const session = table ? tables.authenticate(table.id, cookies(req)[`joa_${table.id}`]) : null;
        const action = parts[2] || "";
        if (!session) return action === "" && req.method === "GET" ? redirect(res, `/?masa=${encodeURIComponent(parts[1] || "")}`) : json(res, 401, { ok: false, error: "session_required" });
        const { player } = session;
        if (req.method === "POST" && !trustedWrite(req)) return json(res, 403, { ok: false, error: "missing_header" });
        const headerClient = String(req.headers["x-joa-client"] || "");
        const clientId = services.hub.owns(table.id, headerClient, player.id) ? headerClient : "";
        if (action === "" && req.method === "GET") {
            if (!url.pathname.endsWith("/")) return redirect(res, `/t/${table.id}/`);
            const nonce = crypto.randomBytes(18).toString("base64");
            return send(res, 200, hostPage({ table, player, build: bundle().build, nonce }), {
                "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
                "Content-Security-Policy": tablePolicy(nonce, [req.headers.host, publicUrl && new URL(publicUrl).host]),
            });
        }
        if (action === "bundle") return sendBundle(req, res, bundle());
        if (action === "fs" && (req.method === "GET" || req.method === "HEAD")) {
            const target = files.resolve(rootsFor(table, player), parts.slice(3).join("/"));
            if (target.error || target.missing || target.root) return send(res, 404, "Bulunamadı", { "Content-Type": "text/plain; charset=utf-8" });
            if (target.product) return serveFile(req, res, target.full, { cache: "public, max-age=3600" });
            return serveFile(req, res, target.full, { cache: "no-cache", headers: memberFileHeaders(target.full) });
        }
        if (action === "events" && req.method === "GET") {
            const requested = String(url.searchParams.get("client") || "");
            if (!CLIENT_ID.test(requested)) return json(res, 400, { ok: false, error: "invalid_client" });
            if (!services.hub.mayUse(table.id, requested, player.id)) return json(res, 409, { ok: false, error: "client_taken" });
            return services.hub.connectEvents(table.id, player, requested, req, res);
        }
        if (action === "rpc" && req.method === "POST") {
            const body = await readJson(req, config.limits.rpc);
            return json(res, 200, await dispatch(context(table, player, clientId), body.op, body.payload));
        }
        if (["upload", "export", "import"].includes(action)) return transfers.handle(action, req, res, context(table, player, clientId), url);
        return json(res, 404, { ok: false, error: "not_found" });
    }

    async function route(req, res) {
        const url = new URL(req.url, "http://joa.local");
        const parts = segments(url.pathname);
        if (!parts) return json(res, 400, { ok: false, error: "invalid_path" });
        if (parts.length === 0 && req.method === "GET")
            return serveFile(req, res, path.join(webRoot, "index.html"), { headers: { "Content-Security-Policy": LOBBY_POLICY } });
        if (parts[0] === "web" && (req.method === "GET" || req.method === "HEAD")) {
            const relative = splitRelative(parts.slice(1).join("/"));
            return relative ? serveFile(req, res, path.join(webRoot, ...relative)) : json(res, 404, { ok: false, error: "not_found" });
        }
        if (parts[0] === "api") return api(req, res, parts, url);
        if (parts[0] === "t") return tableRoute(req, res, parts, url);
        return json(res, 404, { ok: false, error: "not_found" });
    }

    const server = http.createServer((req, res) => {
        route(req, res).catch((error) => {
            if (!error.status) console.error("[joa] istek başarısız:", req.method, req.url, error);
            const message = error.message === "payload_too_large" ? "Gönderilen dosya ya da kayıt çok büyük." : undefined;
            json(res, error.status || 500, { ok: false, error: error.status ? error.message : "server_error", message });
        });
    });
    // WebSocket live channel: /t/<id>/live?client=<id>, same session cookie, same origin only.
    server.on("upgrade", (req, socket) => {
        socket.on("error", () => socket.destroy());
        const url = new URL(req.url, "http://joa.local");
        const parts = segments(url.pathname) || [];
        const table = parts[0] === "t" && parts[2] === "live" && parts.length === 3 ? tables.load(parts[1]) : null;
        const session = table ? tables.authenticate(table.id, cookies(req)[`joa_${table.id}`]) : null;
        const client = String(url.searchParams.get("client") || "");
        if (!session) return websocket.reject(socket, 401, "Unauthorized");
        if (!websocket.sameOrigin(req, publicUrl)) return websocket.reject(socket, 403, "Forbidden");
        if (!CLIENT_ID.test(client)) return websocket.reject(socket, 400, "Bad Request");
        // A tab id seen in the presence list must not let another player take over that tab's channel.
        if (!services.hub.mayUse(table.id, client, session.player.id)) return websocket.reject(socket, 409, "Conflict");
        services.hub.connectSocket(table.id, session.player, client, req, socket);
    });
    server.joa = services;
    server.joa.setPublicUrl = (value) => (publicUrl = normalizePublicUrl(value));
    server.on("close", () => services.hub.close());
    return server;
}

module.exports = { createServer };
