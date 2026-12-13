"use strict";
// The page that hosts the application for one table, replacing Core's NavigateToString.
const BRIDGE_SCRIPTS = [
    "bridge/html-guard.js",
    "bridge/script-nonce.js",
    "bridge/asset-host.js",
    "bridge/transport.js",
    "bridge/media-picker.js",
    "bridge/transfers.js",
    "bridge/web-bridge.js",
    "bridge/live-sync.js",
    "bridge/sheet-refresh.js",
    "bridge/remote-apply.js",
    "invite-link.js",
    "multiplayer/access-rules.js",
    "multiplayer/access.js",
    "multiplayer/first-character.js",
    "multiplayer/table-roster.js",
    "multiplayer/table-panel.js",
    "multiplayer/table-chat.js",
    "multiplayer/connection-lock.js",
    "bridge/boot.js",
];

const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

// Shared documents come from other players: no inline handler or foreign script may run.
// The live channel is a same-host WebSocket; older engines do not count ws:/wss: as 'self'.
function tablePolicy(nonce, hosts = []) {
    const live = [...new Set(hosts.filter((host) => /^[a-z0-9.:[\]-]+$/i.test(String(host || ""))))]
        .flatMap((host) => [`ws://${host}`, `wss://${host}`]).join(" ");
    return [
        "default-src 'self'", `script-src 'nonce-${nonce}' 'strict-dynamic'`, "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:", "media-src 'self' data: blob:", "font-src 'self' data:", `connect-src 'self' blob: data: ${live}`.trim(),
        "worker-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
    ].join("; ");
}

const LOBBY_POLICY = [
    "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "connect-src 'self'",
    "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
].join("; ");

function hostPage({ table, player, build, nonce }) {
    const config = {
        tableId: table.id,
        tableName: table.name,
        player: { id: player.id, name: player.name, role: player.role, color: player.color },
        base: `/t/${table.id}/`,
        build,
    };
    // JSON inside a script element: escape "<" so no value can close the element.
    const literal = JSON.stringify(config).replace(/</g, "\\u003c");
    const scripts = BRIDGE_SCRIPTS.map((src) => `<script nonce="${nonce}" src="/web/${src}?v=${build}"></script>`).join("\n");
    return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${escapeHtml(table.name)} · Ałek’ryŧhæ JOA</title>
<link rel="icon" href="/t/${table.id}/fs/Assets/Bluemoon.png">
<link rel="stylesheet" href="/web/multiplayer/table-panel.css?v=${build}">
<script nonce="${nonce}">window.__JOA_WEB__=${literal};</script>
${scripts}
</head>
<body style="background:#02060b;color:white;font-family:sans-serif;margin:0;padding:0;width:100vw;height:100vh;overflow:hidden;">
<div class="joa-web-loading" data-joa-loading>Masa hazırlanıyor…</div>
</body>
</html>
`;
}

module.exports = { hostPage, tablePolicy, LOBBY_POLICY, BRIDGE_SCRIPTS };
