"use strict";
// Small HTTP helpers: JSON replies, bounded bodies, cookies and request origin checks.
const SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), bluetooth=()",
};

function send(res, status, body, headers = {}) {
    if (res.headersSent) return res.end();
    res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
    res.end(body);
}

function json(res, status, value, headers = {}) {
    send(res, status, JSON.stringify(value), { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
}

function redirect(res, location) {
    send(res, 302, "", { Location: location, "Cache-Control": "no-store" });
}

function readBody(req, limit) {
    return new Promise((resolve, reject) => {
        const declared = Number(req.headers["content-length"] || 0);
        if (declared > limit) return reject(Object.assign(new Error("payload_too_large"), { status: 413 }));
        const chunks = [];
        let size = 0;
        req.on("data", (chunk) => {
            size += chunk.length;
            if (size > limit) {
                reject(Object.assign(new Error("payload_too_large"), { status: 413 }));
                req.destroy();
            } else chunks.push(chunk);
        });
        req.on("end", () => resolve(Buffer.concat(chunks)));
        req.on("error", reject);
    });
}

async function readJson(req, limit) {
    const body = await readBody(req, limit);
    try {
        return JSON.parse(body.toString("utf8") || "{}");
    } catch (_) {
        throw Object.assign(new Error("invalid_json"), { status: 400 });
    }
}

function cookies(req) {
    const out = {};
    for (const part of String(req.headers.cookie || "").split(";")) {
        const index = part.indexOf("=");
        if (index > 0) out[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
    }
    return out;
}

const secureRequest = (req) => !!req.socket.encrypted || String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";

function sessionCookie(req, tableId, token) {
    const flags = ["Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${60 * 60 * 24 * 365}`];
    if (secureRequest(req)) flags.push("Secure");
    return `joa_${tableId}=${encodeURIComponent(token)}; ${flags.join("; ")}`;
}

// Tunnels and reverse proxies connect from loopback, so forwarded requests are remote.
// The Host check stops DNS-rebinding pages from borrowing the local privilege.
const FORWARDED = ["x-forwarded-for", "x-forwarded-host", "x-real-ip", "forwarded", "cf-connecting-ip", "x-original-host"];
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
function isLocal(req) {
    const address = String(req.socket.remoteAddress || "");
    const loopback = address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
    const host = String(req.headers.host || "").toLowerCase().replace(/:\d+$/, "");
    return loopback && LOCAL_HOSTS.has(host) && !FORWARDED.some((name) => req.headers[name]);
}

// Custom header = no cross-site form/fetch can reach state-changing routes without CORS.
const trustedWrite = (req) => req.headers["x-joa"] === "1";

module.exports = { send, json, redirect, readBody, readJson, cookies, sessionCookie, isLocal, trustedWrite, SECURITY_HEADERS };
